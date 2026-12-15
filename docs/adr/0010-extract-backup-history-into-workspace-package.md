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
репозиторій залежав від типу drizzle-бази.

Як відокремити зберігання історії від CLI так, щоб його можна було тестувати й підключати окремо,
з явними залежностями й типами, і не зламати поставку casker одним tarball (ADR-0009)?

## Decision Drivers

- Межа модуля задається типами, а не шляхами до файлів
- Залежності (каталог даних, логер, база) передаються ззовні, без глобального стану й env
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

### Consequences

- Good, because зберігання тестується окремо (`packages/backup-history/tests`), з каталогом, переданим
  напряму, без підміни `CASKER_DATA_DIR`.
- Good, because drizzle більше не імпортується з коду casker; заміна сховища змінює тільки пакет і
  адаптер.
- Good, because міграції більше не копіюються в `dist` casker: пакет читає їх зі свого каталогу.
- Bad, because `npm run build` спершу збирає пакет, а `tsc` casker бачить типи пакета лише після
  цього (тести обходять це alias на `src` пакета у `vitest.config.ts`).
- Bad, because `drizzle-orm` тепер вкладається в tarball casker повністю (~5 МБ розпакованого
  розміру разом із CLI), а не завантажується npm при встановленні.
- Bad, because пакет не версіонується окремо від casker: це внутрішня межа, а не бібліотека для
  сторонніх.

### Confirmation

- `npm pack` містить `node_modules/@casker/backup-history/{dist,migrations}`; встановлений з tarball
  `casker backup list` працює.
- `npm run db:generate` після переносу повідомляє «No schema changes».
- База, створена версією до переносу, відкривається й отримує пропущені міграції.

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

- Supersedes частину ADR-0007 про розташування міграцій і їх копіювання в `dist`.
- Related: [ADR-0003](0003-use-bootstrap-composition-root-with-manual-wiring.md) (підключення в
  bootstrap), [ADR-0009](0009-use-github-actions-for-ci-and-release-for-cd.md) (поставка tarball).
