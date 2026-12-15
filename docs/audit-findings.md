# Audit findings

Defects found while writing tests against the specs (`docs/specs`). Each finding is pinned by a test
marked `it.fails` with a `KNOWN DEFECT (audit A-xx)` comment. When a defect is fixed its test starts
"failing" in CI: remove `.fails` and the comment, then move the row to **Fixed**.

Find them all: `grep -rn "KNOWN DEFECT" tests`

Severity: **High** = data loss or hang, **Medium** = wrong behaviour against the spec, **Low** = quality / observation.

## Confirmed (test pins it)

| ID   | Sev    | Finding                                                                                                                                                                                                                                                                     | Spec                          | Evidence (test)                                                                                                                                        |
| ---- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A-03 | Medium | `DatabaseConnectionConfig.create` (host / port / database validation) is never called. The CLI accepts port `0`, `-1`, `65536`, `99999`, blank host and blank database name and runs the native tool. The validator itself also accepts `NaN` and `1.5` as ports.                | backup-spec §7 (flags invalid) | `CreateBackupCliCommand.integration` (port, host, database); `ConnectionConfig.unit` (NaN, 1.5)                                                         |
| A-05 | Low    | `--type` and `--execution` are free-form strings: `-e kubernetes` and `-t oracle` pass flag parsing and fail (or return `undefined` from `CommandExecutorFactoryImpl`, which has no `default`) later instead of being rejected up front.                                         | backup-spec §10               | `CreateBackupCliCommand.integration` (unknown execution target / database type)                                                                        |
| A-06 | Medium | `BackupResultRepositoryImpl.getAll()` has no `ORDER BY`, so `backup list --all` is not newest-first (it also ignores `--status` / `--driver` in the handler).                                                                                                                | backup-list-spec FR-7         | `BackupResultRepositoryImpl.integration` (newest entry first)                                                                                           |
| A-13 | Medium | `backup list` does not validate its flags: `--status foo`, `--driver foo`, `--limit 0` and `--limit -5` exit 0 and print `No backups found.` instead of an error naming the flag. Marked **[Planned]** in the spec, listed here so the e2e tests that pin it are traceable. | backup-list-spec FR-8 | `backup-list.e2e` (flag validation) |

## Fixed

The tests listed as evidence now pass without `.fails`.

| ID   | Sev    | Finding                                                                                                                        | Fix                                                                                                                                                    |
| ---- | ------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A-01 | High   | `--password` never reached `pg_dump` / `pg_restore`; local mode hung on the password prompt, docker mode failed.               | `9f137bb`: builders pass the password as `PGPASSWORD`, `DockerCommandExecutor` forwards it with `docker exec -e PGPASSWORD` (value stays off argv).    |
| A-02 | High   | A dump that failed with EEXIST deleted the pre-existing backup file.                                                           | `9f137bb`: `BackupEngineImpl` removes the file only when this attempt created it, never on EEXIST.                                                     |
| A-04 | Medium | `-e docker` without `-c` was accepted in `backup`, `restore` and `connection`.                                                 | `410487e` (backup), `e6d0b8f` (restore, connection): `container` is required when `execution` is `docker`. E2e tests unmarked in `f843a33`.            |

## Observations (no failing test: spec allows it or not decided)

| ID   | Sev    | Observation                                                                                                                                                                                                                                                          |
| ---- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-07 | Medium | The recorded `errorMessage` is only `pg_dump exited with code N`. The real cause (`password authentication failed`, `database "x" does not exist`, `Connection refused`, `could not translate host name`) goes only to stderr and is not stored in history, so `backup list` cannot explain a failure. The spec example shows the short message, so this is not asserted; consider capturing stderr. |
| A-08 | Low    | `CreateBackupCommandHandler`: an unsupported database type is thrown before the `try`, so the attempt is not recorded (backup-spec §8 says a result is persisted "for every attempt"); and if saving the `failed` record itself throws, the original backup error is lost. Spec is silent, so tests only check that the command fails. |
| A-09 | Low    | `chalk` is imported in `src` (`CreateBackupCliCommand`, `ListBackupCliCommand`, ...) but is not declared in `package.json` dependencies; it only resolves through a transitive dependency. A global install can break if that hoisting changes.                       |
| A-10 | Low    | `ValueObject.equals` compares props with `===`, so two equal `Date` props are "not equal". Not covered by a test yet.                                                                                                                                                  |
| A-11 | Low    | The database name goes unescaped into the file name (`a/b` creates a sub-path, `..` can leave the output dir). Not covered by a test yet.                                                                                                                              |
| A-12 | Low    | `pg_restore` of a truncated or garbage dump was checked on a tiny dump (3 rows): it is rejected and data is intact. Larger dumps with `--clean` and no `--single-transaction` were not checked and could be dropped before the failure is detected.                         |

## Notes on the test environment

- Tests that need the docker databases are in the `integration-db` project (`*.db.integration.test.ts`, `npm run test:integration:db`). `npm test` runs only `unit` and `integration`, so CI does not need docker.
- Local-mode postgres tests need `pg_dump` on `PATH`; without it they are skipped with a warning.
- Local-mode tests authenticate with `PGPASSWORD` and set it with `vi.stubEnv`, so the real environment is never changed.
