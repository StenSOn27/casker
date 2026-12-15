# Test plan: critical logic, branches and test levels

Levels (see `vitest.config.ts`):

- **unit** (`*.unit.test.ts`): pure logic; every collaborator is a fake. No fs, no sqlite, no child processes.
- **integration** (`*.integration.test.ts`): real fs / sqlite (temp dir via `CASKER_DATA_DIR`) / real child processes (`node -e ...` as a stand-in binary) / real oclif parsing. No databases, no Docker.
- **e2e** (`*.e2e.test.ts`): the built CLI (`dist/bootstrap/bin/run.js`) spawned as a process against the Docker databases from `docker-compose.yml`.

Rule of thumb: if it needs Postgres or `pg_*` tools, it is e2e; if it needs only the disk/sqlite/a process, it is integration; the rest is unit.

Test files live in `tests/<feature>/`, e.g. `tests/backup/BackupEngineImpl.integration.test.ts`.

## Found while planning (decide before writing tests)

| #   | Finding                                                                                                                                                                                                         | Where                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| G1  | `--password` is parsed and put into the connection props, but no builder uses it (`env: {}`), and there is no env/prompt fallback from ADR 0006. A password-protected DB only works if `PGPASSWORD` is already in the environment. | all `Postgres*CommandBuilder`, CLI `toInput`               |
| G2  | If the dump fails because the file already exists (`open(..., 'wx')` → EEXIST), `BackupEngineImpl` `catch` runs `fs.rm(filePath)` and **deletes the pre-existing file**. Contradicts FR-6 (never overwrite).     | `BackupEngineImpl.backup`, `BaseCommandExecutor.run`       |
| G3  | `DatabaseConnectionConfig.create` (host / port / database validation) is never called: the CLI builds plain props, so port `0`, host `""` etc. reach the native tool.                                              | `ConnectionConfig.ts`, the three CLI `toInput`             |
| G4  | `ValueObject.equals` compares with `===`, so two equal `Date` props are "not equal".                                                                                                                             | `ValueObject.valuesEqual`                                  |
| G5  | `CommandExecutorFactoryImpl` has no `default` branch: unknown mode returns `undefined`. `--type`/`--execution` custom flags have no `options`, so any value passes parsing.                                       | `CommandExecutorFactoryImpl`, CLI flags                    |
| G6  | `UnsupportedDatabaseError` is thrown before the `try` in `CreateBackupCommandHandler`, so an unsupported type is not recorded in history; a failing `repository.create` in the failure path masks the original error. | `CreateBackupCommandHandler.handle`                        |
| G7  | `database` is put into the file name unescaped (`a/b` creates a sub-path).                                                                                                                                       | `BackupEngine.buildBackupFileName`                         |

Tests for G1-G7 will first pin the current behaviour (marked `// current behaviour`), then be flipped when the decision is made.

## 1. Shared

### 1.1 `DatabaseConnectionConfig.create` — unit

- host empty → throws; host whitespace only → throws; valid host → ok
- port `0`, `-1`, `65536` → throws; port `1` and `65535` → ok (boundaries)
- database empty / whitespace → throws; valid → ok
- valid props → instance, `props` frozen (G3: not wired into CLI)

### 1.2 `ValueObject` — unit

- `equals(undefined)` / `equals(null)` → false
- other object with `props === undefined` → false
- different number of keys → false
- same keys, one differing value → false
- identical props → true; same instance → true
- `props` is frozen (assignment throws in strict mode)
- two equal `Date` values → false (G4, current behaviour)

### 1.3 `errorMessage` — unit

- `Error` → its message; string; number; object; `null`/`undefined` → `String(...)`

### 1.4 `CommandExecutorFactoryImpl` — unit

- `local` → `LocalCommandExecutor`
- `docker` → `DockerCommandExecutor` (container name passed through)
- unknown mode → `undefined` (G5, current behaviour)

### 1.5 `Local/DockerCommandExecutor` — unit (spawn mocked)

- local: `bin` and `args` passed as is
- docker: `docker exec -i <container> <bin> ...args`
- env = `process.env` overridden by `command.env` (override wins; empty `env` keeps `process.env`)
- `stdoutFile` / `stdinFile` forwarded

### 1.6 `BaseCommandExecutor.run` — integration (real child process)

- exit `0` → resolves
- exit non-zero → rejects with `<bin> exited with code N`
- binary not found (`ENOENT`) → rejects
- killed by signal → rejects `exited with code null`
- `stdoutFile`: parent dirs created; child stdout is written to the file
- `stdoutFile` already exists → rejects with `EEXIST`, existing content untouched (G2)
- `stdinFile`: child reads the file content; missing file → rejects `ENOENT`
- neither file: stdin ignored, no file handles opened
- `stdoutFile` and `stdinFile` both set → `stdinFile` is ignored (`else if`, current behaviour)
- handles are closed on success **and** on failure (no leaked fd; file can be deleted afterwards on Windows)

### 1.7 `@casker/backup-history` — integration (`packages/backup-history/tests`)

- `createBackupHistory` creates the injected `dataDir` (recursive) and `casker.db`, or the injected `fileName`
- `add` → `list` reads every field back; a missing error message reads back as `undefined`; a duplicate id rejects
- `list` is newest first; `status`, `driverType` and `limit` combine; no `limit` returns all
- reopening keeps records; running the migrations twice is a no-op; separate data dirs are independent
- the injected logger receives `history write ok` / `history write failed`

### 1.8 `HandlerCliCommand.run` — unit

- call order: `parseFlags` → `toInput` → `handle` → `onSuccess(result, flags)`
- `parseFlags` rejects → handler never created
- `handle` rejects → `onSuccess` not called, error propagates

### 1.9 `UnsupportedDatabaseError` — unit

- name and message `Unsupported database type: <type>`

## 2. Backup

### 2.1 `BackupResult` — unit

- `succeeded`: status `success`, size, name, uuid id, `createdAt` ≈ now, no error message
- `failed`: status `failed`, size `0`, error message set
- `reconstitute` keeps every given field (incl. id, createdAt) and optional message
- two calls produce different ids

### 2.2 `BackupEngine.buildBackupFileName` — unit

- `<type>-<db>-<ISO>.dump`, with `:` and `.` replaced by `-` (FR-5)
- `database` containing `/` or `..` (G7, current behaviour)

### 2.3 `PostgresBackupCommandBuilder` — unit

- exact `pg_dump` args order: `-h host -p port -U user -d db -Fc`
- port number is stringified; `stdoutFile` equals the given path
- `env` is `{}`, password is not used (G1, current behaviour)

### 2.4 `BackupEngineFactoryImpl` — unit

- `postgresql` → `BackupEngineImpl` with the Postgres builder
- `mysql` → `UnsupportedDatabaseError` (builder missing)

### 2.5 `BackupEngineImpl.backup` — integration (real fs in tmp dir, fake executor that writes bytes)

- success: executor receives the spec with `stdoutFile` inside `outputDir`; result is `success`, `sizeBytes` equals file size, `name` equals database
- executor rejects: partial file removed, `BackupFailedError(reason, filePath)` thrown
- executor rejects with a non-`Error` value → reason is `String(value)`
- file did not exist when `rm` runs → no extra error (`force: true`)
- builder throws → same failure path as executor error
- executor succeeds but file is missing → raw `stat` error (not `BackupFailedError`), nothing recorded
- pre-existing file with the same name: file is deleted by `rm` (G2, current behaviour)
- zero-byte dump → `success` with size `0`

### 2.6 `CreateBackupCommandHandler` — unit (fake repo / factories)

- success: `repository.create` called with the result; returns the result id
- `BackupFailedError`: failed `BackupResult` saved with driver type, `err.filePath`, database name, `err.reason`; the **same** error is rethrown
- non-`BackupFailedError` from `backup()` (e.g. `stat` error): nothing saved, error rethrown
- `repository.create` fails after a successful backup: error rethrown, no failed record
- `repository.create` fails in the failure path: original error is masked (G6, current behaviour)
- `engineFactory.create` throws `UnsupportedDatabaseError`: nothing saved (G6)
- `executorFactory.create` throws: propagates
- executor created with `command.execution`; engine created with `connection.type`

### 2.7 `ListBackupQueryHandler` — unit

- `all: true` → `getAll()`, `limit/status/driver` ignored
- `all: false` / `undefined` → `find(limit, status, driver)` with exact args
- maps every field (incl. `errorMessage` present and absent)
- empty repository → `[]`

### 2.8 `BackupResultMapper` — unit

- `toDomain`: `errorMessage` `null` → `undefined`; ISO string → `Date`
- `toPersistence`: `undefined` message → `null`; `Date` → ISO string
- round trip `domain → row → domain` keeps all fields

### 2.9 `BackupResultRepositoryImpl` — integration (real sqlite + migrations)

- `create` returns id; row can be read back (incl. failed with message)
- duplicate id → rejects
- `getAll`: empty; many rows
- `find`: `limit` respected; `limit` larger than row count; `limit: 0`
- `find` filter by `status`; by `driverType`; by both; by neither
- `find` orders by `createdAt` descending

### 2.10 `CreateBackupCliCommand` — unit (`toInput`, `onSuccess`) + integration (oclif parse)

- parse: each required flag missing → error (`type`, `host`, `port`, `username`, `database`, `execution`)
- parse: `password` optional; `port` not an integer → error; `outputDir` defaults to `./backups`
- constraint: `execution=docker` without `container`; `execution=local` with `container` (verify actual oclif semantics, then pin)
- parse accepts any `type`/`execution` string (G5, current behaviour)
- `toInput`: maps every flag; local mode → `container` is `undefined`
- `onSuccess`: prints `Backup created successfully! Backup ID: <id>`

### 2.11 `ListBackupCliCommand` — unit

- defaults: `limit` 10, `all/json` false, no filters
- `formatSize`: `0`, `999`, `1000`, `999_999`, `1_000_000` → `B` / `KB` / `MB` boundaries
- `toRow`: id cut to 8 chars; `failed` vs `success` colour branch; date as UTC string
- `--json` → JSON of the items, also for an empty list (`[]`, checked before the empty branch)
- empty list, no json → `No backups found.`
- item with `errorMessage` → extra `error: ...` line; item without → none
- `toInput` maps `limit/status/driver/all`

## 3. Connection

- `ConnectionCommandHandler` — unit: executor created from `execution`, engine from `connection.type`, `connection()` called; engine error propagates
- `ConnectionEngineImpl` — unit: success resolves; executor error → `ConnectionFailedError(message)`; non-`Error` rejection → `String(value)`
- `PostgresConnectionCommandBuilder` — unit: `pg_isready -q -h -p -U -d` exact args; no stdout/stdin file; `env {}` (G1)
- `ConnectionEngineFactoryImpl` — unit: `postgresql` ok; `mysql` → `UnsupportedDatabaseError`
- `ConnectionCliCommand` — unit/integration: same flag/constraint matrix as 2.10 (no `outputDir`), `toInput`, `onSuccess` prints `OK`

## 4. Restore

- `RestoreCommandHandler` — unit: passes `backupFilePath` to `restore`; engine error propagates; nothing is written to history
- `RestoreEngineImpl` — unit: success; executor error → `RestoreFailedError(message)`; non-`Error` rejection
- `PostgresRestoreCommandBuilder` — unit: `pg_restore -Fc -v -h -p -U -d ... --clean --if-exists`, `stdinFile` equals the file path, no `stdoutFile`
- `RestoreEngineFactoryImpl` — unit: `postgresql` ok; `mysql` → `UnsupportedDatabaseError`
- `BaseCommandExecutor` with `stdinFile` that does not exist → covered by 1.6, plus an integration test that `RestoreEngineImpl` wraps it into `RestoreFailedError`
- `RestoreCliCommand` — unit/integration: flag matrix as 2.10; `filepath` required; `toInput` maps `filepath` → `backupFilePath`; `onSuccess` message

## 5. Bootstrap

- `getBackupHistory()` (`src/bootstrap/history.ts`) — integration: creates the history in `CASKER_DATA_DIR` (or the OS data dir) once, on first use, and reuses it
- `COMMANDS` registry — integration: keys `backup`, `backup:list`, `restore`, `connection`; each class `createHandler()` returns the matching handler type (the sqlite-backed ones open the history on first use)
- `compose*` functions — unit/integration: wire the expected handler class with the given executor factory

## 6. Cross-slice flows — integration (no databases)

- `CreateBackupCommandHandler` + `BackupEngineImpl` + real sqlite + fake executor writing a file → history row `success`, listed by `ListBackupQueryHandler`
- same with a failing executor → history row `failed` with the reason, no file left on disk
- list filters (`status`, `driver`, `limit`, `all`) over a mixed history

## 7. End-to-end — real CLI + Docker databases (`npm run test:db:up`)

Env: `CASKER_DATA_DIR` = temp dir per test file, `PGPASSWORD` from `.env.test` (G1), run serially.

| #   | Scenario                                                                                                                      | Asserts                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| E1  | `connection` local, valid Postgres                                                                                            | exit 0, prints `OK`                                                     |
| E2  | `connection` wrong port / wrong user / unknown db                                                                             | non-zero exit, `ConnectionFailedError` message                          |
| E3  | `connection` docker mode with the compose container                                                                           | exit 0                                                                  |
| E4  | `connection` docker mode, container does not exist                                                                            | non-zero exit                                                           |
| E5  | `backup` local, valid DB                                                                                                      | file `postgresql-<db>-<ts>.dump` exists, size > 0, valid custom format |
| E6  | `backup` docker mode                                                                                                          | file written on the **host**, size > 0                                  |
| E7  | `backup` to a non-existing nested `-o` dir                                                                                    | directories created                                                     |
| E8  | `backup` default `-o`                                                                                                         | file in `./backups` of the cwd                                          |
| E9  | `backup` wrong credentials / unknown database                                                                                 | non-zero exit, no file left, history row `failed` with the reason       |
| E10 | `backup` with an unsupported `-t mysql`                                                                                       | non-zero exit, `Unsupported database type: mysql`                       |
| E11 | `backup list` after E5 + E9                                                                                                   | success and failed rows, `--status`, `--driver`, `--limit`, `--all`, `--json` |
| E12 | `backup list` on an empty history                                                                                             | `No backups found.`, `--json` prints `[]`                               |
| E13 | Round trip: create table + rows → `backup` → modify/drop data → `restore`                                                     | data equals the original after restore (`--clean --if-exists`)          |
| E14 | `restore` with a missing file                                                                                                 | non-zero exit, `RestoreFailedError`                                     |
| E15 | `restore` with a corrupted file                                                                                               | non-zero exit                                                           |
| E16 | `restore` docker mode (file on host is streamed into `docker exec -i`)                                                        | data restored                                                           |
| E17 | Flag validation through the real binary: missing required flag; non-integer port; `-e docker` without `-c`                    | non-zero exit, oclif error text                                         |
| E18 | Real history DB is untouched                                                                                                  | the temp `CASKER_DATA_DIR` contains `casker.db`; the user data dir is not read or written |

MySQL / MariaDB / Mongo containers exist in `docker-compose.yml`, but there are no builders yet: only the `Unsupported database type` path (E10) is tested until they are implemented.

## Order of work

1. unit: shared → backup → connection → restore (fast, pins current behaviour incl. G1-G7)
2. integration: `BaseCommandExecutor`, `DataSource`, repository, `BackupEngineImpl`, cross-slice flows, oclif parsing
3. e2e: E1-E5, E9, E13 first (the core promise: backup and restore really work), then the rest
4. enable coverage thresholds in `vitest.config.ts` once the base is in
