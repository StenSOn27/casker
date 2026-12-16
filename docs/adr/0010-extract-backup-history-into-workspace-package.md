---
status: accepted
date: 2026-12-16
decision-makers: StenSOn27
---

# Винести історію бекапів в окремий workspace-пакет `@casker/backup-history`

## Context and Problem Statement

Історія бекапів (SQLite-файл, схема drizzle, міграції, запити) була розкидана по CLI:
`shared/infrastructure/persistance/config/data-source.ts`, схема й міграції в
`backup/infrastructure/persistance`, конфіг drizzle-kit у `bootstrap`. `DataSource` сам читав
`CASKER_DATA_DIR`, тому тести перемикали змінну середовища, щоб підсунути інший каталог, а
репозиторій залежав від типу drizzle-бази. За ADR-0002 зберігання лежало в шарі infrastructure
слайсу `backup`, але межу між ним і рештою CLI нічого не закріплювало.

Як відокремити зберігання історії від CLI так, щоб його можна було тестувати й підключати окремо,
з явними залежностями й типами, і не зламати поставку casker одним tarball (ADR-0009)?

## Decision Drivers

- Межа модуля задається типами, а не шляхами до файлів
- Залежності пакета (каталог даних, логер, база) передаються ззовні, без глобального стану й env
- Домен casker не залежить від drizzle й SQLite, а пакет не залежить від домену casker
- CD і далі ставить casker з одного `npm pack` tarball без публікації інших пакетів
- Наявні бази користувачів відкриваються без змін (ті самі таблиця й журнал міграцій)

## Considered Options

- npm workspace-пакет у цьому репозиторії, вкладений у tarball casker через `bundleDependencies`
- Окремий пакет, опублікований у npm
- Лишити код у `src/`, лише перенести в окремий каталог

## Decision Outcome

Обрано workspace-пакет `packages/backup-history` (`@casker/backup-history`, `private`), який
casker підключає як залежність і вкладає у свій tarball через `bundleDependencies`.

- Пакет володіє схемою, міграціями (`packages/backup-history/migrations`), drizzle і `node:sqlite`.
  Його публічний API — типи `BackupRecord`, `BackupHistory`, `BackupHistoryQuery`,
  `BackupHistoryOptions`, `HistoryLogger` і функції з `src/index.ts`; збірка дає `.d.ts`.
- DI: `SqliteBackupHistory` отримує відкриту базу й логер через конструктор;
  `createBackupHistory({ dataDir, fileName?, logger? })` — композиційний корінь пакета. Пакет не
  читає змінних середовища.
- Casker лишає порт `BackupResultRepository` у домені. `BackupResultRepositoryImpl` став адаптером:
  мапить `BackupResult` ↔ `BackupRecord` і делегує пакету. `src/bootstrap/history.ts` визначає
  каталог (`CASKER_DATA_DIR` або каталог даних ОС) і ліниво створює історію з `LoggerImpl`.
- Таблиця, колонки й файли міграцій не змінились, тому бази, створені попередніми версіями,
  читаються й домігровуються як раніше.
- Слайс `backup` (ADR-0002) лишає домен, application і адаптер; з його шару infrastructure пішли
  тільки схема, міграції й робота з SQLite.

### Consequences

- Good, because зберігання тестується окремо (`packages/backup-history/tests`), з каталогом, переданим
  напряму, без підміни `CASKER_DATA_DIR`.
- Good, because drizzle більше не імпортується з коду casker; заміна сховища змінює тільки пакет і
  адаптер.
- Good, because міграції більше не копіюються в `dist` casker: пакет читає їх зі свого каталогу.
- Bad, because `npm run build` спершу збирає пакет, а `tsc` casker бачить типи пакета лише після
  цього (тести обходять це alias на `src` пакета у `vitest.config.ts`).
- Bad, because `drizzle-orm` вкладається в tarball casker: стиснутий tarball виріс з 42 КБ до
  854 КБ, розпакований — зі 191 КБ до 5,2 МБ. Розмір встановлення майже не змінився (раніше npm
  завантажував drizzle окремо), але його версія тепер зафіксована в релізі casker: виправлення в
  drizzle доходить до користувачів лише з новим релізом casker, і npm не може дедуплікувати пакет.
- Bad, because пакет не версіонується окремо від casker: це внутрішня межа, а не бібліотека для
  сторонніх.
- Bad, because рішення спирається на npm: workspace лінкується через `npm install`/`npm ci`, а
  вкладення робить `npm pack` з `bundleDependencies`. pnpm і yarn обробляють workspace-залежності
  в bundle інакше, тому збирати реліз треба саме npm (як у CD).

### Confirmation

- CD (ADR-0009) на кожен реліз ставить tarball через `npm install -g` і запускає
  `casker backup list --json` з тимчасовим `CASKER_DATA_DIR`: команда має повернути `[]` і створити
  `casker.db`. `casker --version` для цього не підходить, бо не вантажить ні oclif, ні пакет.
- Тести пакета (`packages/backup-history/tests`) і адаптера в casker виконуються в CI.
- Code review: код у `src/` не імпортує `drizzle-orm`, а пакет не імпортує нічого з `src/`.
- Під час переносу додатково перевірено вручну: `npm run db:generate` повідомляє «No schema
  changes», а база, створена версією до переносу, відкривається й отримує пропущені міграції.

## Pros and Cons of the Options

### Workspace-пакет, вкладений через `bundleDependencies`

- Good, because одна збірка й один tarball, як вимагає CD (ADR-0009).
- Good, because межа модуля явна (`package.json#exports`, типи).
- Bad, because tarball більший через вкладені залежності пакета.

### Окремий пакет у npm

- Good, because пакет версіонується й використовується незалежно.
- Bad, because потрібні публікація, токени й узгодження версій у CD заради пакета без інших
  споживачів.

### Каталог у `src/`

- Good, because нуль змін у збірці й поставці.
- Bad, because межа тримається лише на домовленості про імпорти, а DI й типи нічим не закріплені.

## More Information

- Supersedes частину [ADR-0007](0007-use-drizzle-orm-with-node-sqlite-for-backup-history.md) про
  розташування міграцій, їх копіювання в `dist` і створення з'єднання в `DataSource`; вибір Drizzle
  з `node:sqlite` лишається в силі.
- Related: [ADR-0002](0002-use-vertical-slices-with-clean-architecture-layers.md) (слайси й шари),
  [ADR-0003](0003-use-bootstrap-composition-root-with-manual-wiring.md) (підключення в bootstrap),
  [ADR-0009](0009-use-github-actions-for-ci-and-release-for-cd.md) (поставка tarball і smoke-тест).
