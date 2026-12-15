# Звіт мутаційного тестування

Інструмент: Stryker 10.1.1, `stryker.config.json`. Мутуються шари `domain` і `application`
усіх слайсів. Тести, які запускає Stryker: проєкти `unit` та `integration` з
`vitest.stryker.config.ts`. Тести `integration-db` і `e2e` у мутаційний прогін не входять.

Відтворити: `npm run mutation`. HTML-звіт з'являється в `reports/mutation/mutation.html`.

## Результат

| Прогін                         | Score   | Score (покрите) | Killed | Survived | No coverage |
| ------------------------------ | ------- | --------------- | ------ | -------- | ----------- |
| До (main `2d0a335`)            | 68.38 % | 85.11 %         | 80     | 14       | 23          |
| Після (нові тести з цього PR)  | 97.44 % | 97.44 %         | 114    | 3        | 0           |

На коміті `8dccfb1` було 13 мутантів без покриття. Стало 23, бо в обробники restore і
connection додали логування, а юніт-тестів у цих обробників не було.

## Вижилі мутанти (14)

Класи: **прогалина** (тест мав би це помітити), **прийнятний** (зміна не впливає на
поведінку, яку варто фіксувати на цьому рівні), **еквівалентний** (поведінка не змінюється).

| #   | Файл:рядок                         | Мутація                                        | Клас       | Обґрунтування                                                                                                                                       | Після      |
| --- | ---------------------------------- | ---------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 1   | `CreateBackupCommandHandler.ts:46` | `err instanceof BackupFailedError` → `true`    | прогалина  | Неочікувана помилка (не від дампа) записувалась би в історію як `failed` з `undefined` шляхом. Тест перевіряв лише, що помилка прокидається далі. | killed     |
| 2   | `ValueObject.ts:26`                | `keysA.length !== keysB.length` → `false`      | прогалина  | Об'єкт з додатковими полями вважався б рівним. Жоден тест не порівнював VO з різною кількістю полів (test-plan §1.2).                                 | killed     |
| 3   | `ValueObject.ts:35`                | `\|\|` → `&&`                                  | прогалина  | `equals(null)` / `equals(undefined)` падав би з `TypeError`. Не тестувалось.                                                                        | killed     |
| 4   | `ValueObject.ts:35`                | умова → `false`                                | прогалина  | Те саме: `equals(undefined)` не тестувався.                                                                                                         | killed     |
| 5   | `ValueObject.ts:35`                | `vo === null` → `false`                        | прогалина  | `equals(null)` не тестувався.                                                                                                                       | killed     |
| 6   | `ValueObject.ts:35`                | `vo === undefined` → `false`                   | прогалина  | `equals(undefined)` не тестувався.                                                                                                                  | killed     |
| 7   | `ValueObject.ts:38`                | `vo.props === undefined` → `false`             | прогалина  | Об'єкт без `props` не тестувався.                                                                                                                   | killed     |
| 8   | `BackupFailedError.ts:6`           | текст повідомлення → `""`                      | прогалина  | Повідомлення друкується в stderr. Перевірялось тільки в e2e, яких Stryker не запускає.                                                              | killed     |
| 9   | `BackupFailedError.ts:7`           | `name` → `""`                                  | прогалина  | Ім'я помилки друкується в stderr, e2e шукає `BackupFailedError`. Юніт-тесту не було.                                                                | killed     |
| 10  | `HistoryWriteError.ts:4`           | `name` → `""`                                  | прогалина  | Те саме, що №9.                                                                                                                                     | killed     |
| 11  | `DatabaseErrors.ts:4`              | `name` → `""`                                  | прогалина  | Те саме, що №9.                                                                                                                                     | killed     |
| 12  | `CreateBackupCommandHandler.ts:31` | лог `backup started …` → `""`                  | прийнятний | Текст логу. Перевіряється в `backup.e2e.test.ts`, який не входить у мутаційний прогін.                                                               | survived   |
| 13  | `CreateBackupCommandHandler.ts:43` | лог `backup saved status=success …` → `""`     | прийнятний | Те саме, що №12.                                                                                                                                    | survived   |
| 14  | `CreateBackupCommandHandler.ts:55` | лог `backup saved status=failed …` → `""`      | прийнятний | Текст логу на шляху помилки. Не впливає на результат команди та історію.                                                                            | survived   |

Еквівалентних мутантів серед вижилих не знайдено.

## Мутанти без покриття (23)

| Файл                          | Кількість | Причина                                                                 | Після  |
| ----------------------------- | --------- | ----------------------------------------------------------------------- | ------ |
| `RestoreCommandHandler.ts`    | 7         | Обробник перевірявся лише e2e і `integration-db`.                       | killed |
| `ConnectionCommandHandler.ts` | 7         | Те саме.                                                                | killed |
| `RestoreFailedError.ts`       | 2         | Створюється тільки в інфраструктурі, яку Stryker не мутує і не покриває. | killed |
| `ConnectionFailedError.ts`    | 2         | Те саме.                                                                | killed |
| `ValueObject.ts`              | 5         | Гілки `equals` для `null`, `undefined`, без `props`, різної кількості полів. | killed |

## Нові тести

- `tests/shared/unit/ValueObject.unit.test.ts`: `equals` з `undefined`, `null`, об'єктом без
  `props`, з додатковим полем.
- `tests/backup/unit/CreateBackupCommandHandler.unit.test.ts`: неочікувана помилка рушія не
  записується в історію (вбиває №1).
- `tests/shared/unit/DomainErrors.unit.test.ts`: `name` і `message` усіх доменних помилок.
- `tests/restore/unit/RestoreCommandHandler.unit.test.ts`,
  `tests/connection/unit/ConnectionCommandHandler.unit.test.ts`: виклик рушія, логи успіху і
  помилки, прокидання помилки.

## Що показав прогін

`CreateBackupCommandHandler.ts` мав 100 % покриття рядків і гілок, але мутант №1 вижив:
тест виконував гілку з неочікуваною помилкою, проте не перевіряв, що в історію нічого не
записано. Так само `ValueObject.equals` викликався в тестах `ConnectionConfig`, але тільки з
коректними об'єктами, тож перевірки на `null`/`undefined` і кількість полів були не захищені.
