---
status: accepted
date: 2026-11-28
decision-makers: StenSOn27
---

# Use Drizzle ORM with the built-in node:sqlite module to store the backup history

## Context and Problem Statement

Casker stores the history of backups (`casker backup list`) in a local database file in the
application data directory. The first implementation used `better-sqlite3` together with TypeORM.

`better-sqlite3` is a native module that gets its binary through an install script. Package managers
(npm and others) do not run install scripts of dependencies without the user's permission. As a
result, for users who install Casker globally from npm, the native binary is not installed, the
history database cannot be initialized and the CLI does not work. This cannot be fixed from the side
of the package, because the permission has to be given by the user.

How should the backup history be stored so that Casker works right after a normal installation,
without giving up a typed schema and automatic migrations?

## Decision Drivers

- Casker must work immediately after `npm install -g`, without extra steps from the user
- No native dependency that requires an install script
- Support for queries (the history is listed and filtered)
- Safe access when several Casker processes run at the same time
- No hand-written SQL and no hand-written mapping of rows
- Versioned schema migrations for existing history databases
- Few dependencies

## Considered Options

- Drizzle ORM with the `node:sqlite` driver (SQLite built into Node.js)
- `node:sqlite` directly, without an ORM
- `better-sqlite3` (with TypeORM) and an instruction for users to approve its build script
  (`approve-builds`)
- `sql.js` (SQLite compiled to WebAssembly)
- A JSON file

## Decision Outcome

Chosen option: "Drizzle ORM with the `node:sqlite` driver", because it removes the native module
and still keeps a typed ORM. `node:sqlite` is part of Node.js itself, so there is nothing to build
or download and no install script that a package manager may refuse to run. Drizzle is a pure
TypeScript package with no install script, it has an official `node:sqlite` driver
(`drizzle-orm/node-sqlite`), and it gives a typed schema and query builder, so no raw SQL has to be
written.

The history is still a real SQLite database file. `better-sqlite3`, TypeORM and `reflect-metadata`
are removed from the dependencies. The schema is described with `drizzle-orm/sqlite-core`, queries
use the Drizzle query builder, and the connection is created in `DataSource` with
`drizzle({ client: new DatabaseSync(...) })`.

Schema changes are handled by `drizzle-kit` (a dev dependency): `npm run db:generate` creates SQL
migration files from the schema, and `migrate()` from `drizzle-orm/node-sqlite/migrator` applies
them at application start. The generated migration files are copied to `dist` by the build script.

This decision supersedes the first version of this ADR, which chose `node:sqlite` without an ORM.
That version was written before Drizzle was considered; Drizzle solves the same install-script
problem and removes the cost of hand-written SQL and hand-written migrations.

### Consequences

- Good, because Casker works after a normal global installation, with no steps for the user and no
  dependence on the package manager's script policy.
- Good, because there is no native module to build or download, so installation is simpler and more
  reliable.
- Good, because the schema is typed, queries are built with the query builder, and no SQL has to be
  written or mapped by hand.
- Good, because migrations are generated from the schema by `drizzle-kit` and applied by the
  built-in migrator, which replaces the TypeORM migrations.
- Good, because the history is a regular SQLite database, and safe access from several processes is
  handled by SQLite.
- Good, because `better-sqlite3`, TypeORM and `reflect-metadata` are removed, and the only runtime
  addition is `drizzle-orm`.
- Bad, because `node:sqlite` requires a recent Node.js version. It is available without a flag only
  in Node 22.13.0 and later, so the minimum version is declared in the `engines` field of
  `package.json` (`>=22.13.0`).
- Bad, because `node:sqlite` is a young part of Node.js. Depending on the Node version it may still
  be marked as experimental, may print a warning, and its API may change.
- Bad, because the Drizzle `node:sqlite` driver and `drizzle-kit` are used in their `1.0.0` release
  candidate versions, so their API may still change before the stable release.
- Bad, because the migration files are not TypeScript and are not compiled by `tsc`, so the build
  script has to copy them into `dist`.
- Bad, because the API of `node:sqlite` is synchronous, which blocks the event loop while a query
  runs. This is acceptable for a short-lived CLI but should be kept in mind.

### Confirmation

Code review: persistence uses Drizzle with `node:sqlite` only, and `better-sqlite3` and TypeORM are
not in the dependencies.

## Pros and Cons of the Options

### Drizzle ORM with the `node:sqlite` driver

- Good, because it has no native module and no install script (`node:sqlite` is built in, Drizzle
  is pure TypeScript).
- Good, because it provides a typed schema, a query builder and generated migrations.
- Good, because it is a real SQLite database with safe concurrent access.
- Bad, because it requires a recent Node.js and uses release candidate versions of Drizzle (see
  Consequences).

### `node:sqlite` directly, without an ORM

- Good, because it is built in and has no extra dependency at all.
- Bad, because queries are written in SQL and mapped to domain objects by hand.
- Bad, because there are no migrations, and a replacement for applying schema changes to an
  existing history database has to be written.

### `better-sqlite3` (with TypeORM) and an `approve-builds` instruction

- Good, because it is mature, fast and widely used, and TypeORM provides entities and migrations.
- Bad, because it is a native module with an install script. Without the user's permission the
  script is not run, the database is not initialized and the CLI does not work.
- Bad, because the permission has to be given by the user, so it cannot be fixed from the side of
  the package. An instruction in the documentation does not help the users who do not read it, and
  the failure looks like a broken tool.

### `sql.js`

- Good, because it needs no native build or install script.
- Good, because it supports SQL.
- Bad, because the database lives in memory: the whole database is loaded into memory and the whole
  file has to be saved again when the data changes.

### A JSON file

- Good, because it needs no dependency and is simple.
- Bad, because there are no SQL queries.
- Bad, because the file is read completely on every access.
- Bad, because there is no protection against concurrent writes from several processes.

## More Information

- Partly superseded by
  [ADR-0010](0010-extract-backup-history-into-workspace-package.md): the schema, the migrations and
  the connection moved into the `@casker/backup-history` workspace package. Migrations are read from
  the package and are no longer copied into `dist`, and `DataSource` was replaced by
  `createBackupHistory()`. The choice of Drizzle with `node:sqlite` still stands.
- Related: [ADR-0002](0002-use-vertical-slices-with-clean-architecture-layers.md) (where the
  database connection is created and how repositories receive it)
- Related: [ADR-0003](0003-use-bootstrap-composition-root-with-manual-wiring.md) (the composition
  root that creates it)
