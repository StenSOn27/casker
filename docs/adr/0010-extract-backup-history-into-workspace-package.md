---
status: accepted
date: 2026-12-16
decision-makers: StenSOn27
---

# Extract the backup history into the `@casker/backup-history` workspace package

## Context and Problem Statement

The backup history is the only place where Casker itself works with a database from its own code:
its own SQLite file, schema, migrations and Drizzle. Backup and restore work with the user's
database only through `pg_dump` and `pg_restore` (see
[ADR-0004](0004-use-native-database-tools-instead-of-drivers.md)).

The S2 and S4 load scenarios (`backup list`) go through the history, and `backup` also writes to it
after every run. `EXPLAIN QUERY PLAN` in the baseline showed a full table scan and sorting through a
temporary B-tree: on 10000 records, `backup list --limit 50` took 12 ms of SQL, and 0.2 ms after the
index on `created_at` was added.

The history code was spread over `shared`, `backup` and `bootstrap`, and the database read
`CASKER_DATA_DIR` by itself, so tests replaced the environment variable to get their own database.

Most of the time actually went to the CLI start (S1: 211 ms), but oclif cannot be extracted, so it
was optimized in place, and the history was extracted.

## Decision Drivers

- The history is the only code in Casker that works with a database directly
- S2, S4 and every `backup` run go through the history
- The history code was spread over `shared`, `backup` and `bootstrap`
- The database read `CASKER_DATA_DIR` itself, so tests had to replace the environment variable
- The CLI start (oclif) cannot be extracted and is optimized in place instead

## Considered Options

- An npm workspace package in this repository, bundled into the Casker tarball with
  `bundleDependencies`
- A separate package published to npm
- Keeping the code in `src/` and only moving it into its own folder

## Decision Outcome

Chosen option: "An npm workspace package in this repository, bundled into the Casker tarball",
because the history is the only part of Casker that works with a database from code, S2, S4 and
`backup` go through it, its code was spread over three places and read `CASKER_DATA_DIR` by
itself, while oclif, which takes most of the time, cannot be extracted.

- The package is `packages/backup-history` (`@casker/backup-history`, `private`). Casker depends on
  it and ships it inside its own `npm pack` tarball through `bundleDependencies`, so CD
  ([ADR-0009](0009-use-github-actions-for-ci-and-release-for-cd.md)) still installs one tarball.
- The package owns the schema (`src/schema.ts`), the migrations (`migrations/`), Drizzle and
  `node:sqlite`. The table, its columns and the migration files are unchanged, so databases written
  by earlier versions open and receive pending migrations as before.
- The main entry `@casker/backup-history` is the contract Casker depends on: the types
  `BackupRecord`, `BackupStatus`, `BackupHistory` (`add`, `list`, `close`), `BackupHistoryQuery`,
  `BackupHistoryOptions` and `HistoryLogger`, and the function `createBackupHistory`. The build emits
  `.d.ts` files, referenced from `exports` in the package's `package.json`.
- The entry `@casker/backup-history/sqlite` exposes the SQLite implementation (`SqliteBackupHistory`,
  `openHistoryDatabase`, `migrateHistoryDatabase`, `closeHistoryDatabase`, `HistoryDatabase`,
  `MIGRATIONS_DIR`). It is used by the package tests and by `scripts/perf/explain.js`; Casker does not
  import it.
- Dependency injection: `SqliteBackupHistory` receives an open database and a logger through its
  constructor. `createBackupHistory({ dataDir, fileName?, logger? })` is the package's composition
  root: it opens `<dataDir>/<fileName>`, applies the migrations and returns a `BackupHistory`. The
  package reads no environment variables.
- Casker keeps the `BackupResultRepository` port in the domain of the `backup` slice.
  `BackupResultRepositoryImpl` is an adapter: `BackupResultMapper` maps `BackupResult` to
  `BackupRecord` and back, and the adapter delegates to `BackupHistory`.
- `src/bootstrap/history.ts` is where Casker connects the package
  ([ADR-0003](0003-use-bootstrap-composition-root-with-manual-wiring.md)): `getBackupHistory()`
  resolves the data directory (`CASKER_DATA_DIR`, or the OS data directory through `env-paths`) and
  creates the history with `LoggerImpl` on first use. Only the composition roots of `backup` and
  `backup list` call it.
- `npm run build` builds the package first, then the CLI. `npm run db:generate` runs drizzle-kit in
  the package.

### Consequences

- Good, because tests pass the data directory to `createBackupHistory` directly and no longer
  replace `CASKER_DATA_DIR`.
- Good, because code in `src/` no longer imports `drizzle-orm`; storage changes are limited to the
  package and the adapter.
- Good, because the migrations are read from the package and are no longer copied into `dist` by the
  build script.
- Bad, because `drizzle-orm` is bundled into the Casker tarball: the packed tarball grew from 42 KB
  to 854 KB (unpacked: from 191 KB to 5.2 MB). The installed size is about the same, because npm
  downloaded Drizzle before as well, but its version is now fixed in each Casker release: a fix in
  Drizzle reaches users only with a new Casker release, and npm cannot deduplicate it.
- Bad, because `tsc` for the CLI sees the package types only after the package is built. Tests work
  around this with an alias to the package sources in `vitest.config.ts` and
  `vitest.stryker.config.ts`.
- Bad, because the solution depends on npm: the workspace is linked by `npm install` / `npm ci` and
  bundled by `npm pack` with `bundleDependencies`. pnpm and yarn handle bundled workspace
  dependencies differently, so releases have to be built with npm, as CD does.
- Bad, because the package is not versioned separately from Casker. It is an internal boundary, not
  a library for other consumers.

### Confirmation

- CD installs the packed tarball with `npm install -g` and runs `casker backup list --json` with a
  temporary `CASKER_DATA_DIR`; the command must print `[]` and create `casker.db`.
  `casker --version` is not enough for this, because it loads neither oclif nor the package.
- The package tests (`packages/backup-history/tests`) and the adapter tests in Casker run in CI.
- Code review: code in `src/` does not import `drizzle-orm` or `@casker/backup-history/sqlite`, and
  the package does not import anything from `src/`.
- Checked once during the extraction: `npm run db:generate` reports "No schema changes", and a
  database created by the previous version opens and receives the missing migration.

## Pros and Cons of the Options

### An npm workspace package bundled into the Casker tarball

- Good, because Casker is still built and released as one tarball.
- Good, because the boundary is defined by the package's `exports` and its types.
- Bad, because the tarball is larger, since the package's dependencies are bundled into it.
- Bad, because it depends on npm's workspace and bundling behaviour.

### A separate package published to npm

- Good, because the package could be versioned and used independently.
- Bad, because CD would have to publish a second package, with a registry token and coordinated
  versions, for a package that has no other consumers.

### Keeping the code in `src/` in its own folder

- Good, because the build and the release stay unchanged.
- Bad, because the boundary depends only on import conventions, and nothing fixes the types or the
  injected dependencies.

## More Information

- Partly supersedes [ADR-0007](0007-use-drizzle-orm-with-node-sqlite-for-backup-history.md): the
  location of the migrations, copying them into `dist`, and creating the connection in
  `DataSource`. The choice of Drizzle with `node:sqlite` still stands.
- Related: [ADR-0002](0002-use-vertical-slices-with-clean-architecture-layers.md) (slices and layers;
  the `backup` slice keeps its domain, application and the adapter)
- Related: [ADR-0003](0003-use-bootstrap-composition-root-with-manual-wiring.md) (the composition
  root that connects the package)
- Related: [ADR-0009](0009-use-github-actions-for-ci-and-release-for-cd.md) (the tarball release and
  its smoke test)
- Measurements: `bench/results/baseline/explain.json` and
  `bench/results/after-created-at-index/explain.json` (query plans and SQL timings),
  `bench/results/baseline/S1.json` (CLI start)
