# casker

A command-line tool for backing up and restoring databases. Casker runs the native database tools
(`pg_dump`, `pg_restore`, `pg_isready`) either on your machine or inside a Docker container, and
keeps a local history of backups.

<!-- toc -->

- [casker](#casker)
- [Features](#features)
- [Requirements](#requirements)
- [Usage](#usage)
- [Examples](#examples)
- [Passwords](#passwords)
- [Commands](#commands)
- [Backup history](#backup-history)
- [Development](#development)
- [License](#license)

<!-- tocstop -->

# Features

- Back up a database to a file
- Restore a database from a backup file
- Test a database connection
- List backup history, with filters and JSON output
- Run the database tools locally (`-e local`) or in a Docker container (`-e docker -c <name>`)

Only PostgreSQL (`-t postgresql`) is supported at the moment. MySQL is not implemented yet.

# Requirements

- Node.js 22.13.0 or later
- For `-e local`: the PostgreSQL client tools available in `PATH`
- For `-e docker`: Docker, and a running container that includes the PostgreSQL client tools

# Usage

<!-- usage -->

```sh-session
$ npm install -g casker-cli
$ casker COMMAND
running command...
$ casker (--version)
casker-cli/1.0.10 win32-x64 node-v24.20.0
$ casker --help [COMMAND]
USAGE
  $ casker COMMAND
...
```

<!-- usagestop -->

# Examples

Test a connection to a local database:

```sh
casker connection -t postgresql -h localhost -p 5432 -U admin -d app -e local
```

Back up a database running in a Docker container:

```sh
casker backup -t postgresql -h localhost -p 5432 -U admin -d app -e docker -c my-postgres -o ./backups
```

Restore it from a backup file:

```sh
casker restore -t postgresql -h localhost -p 5432 -U admin -d app -e docker -c my-postgres -f ./backups/<file>
```

Show failed backups:

```sh
casker backup list --status failed
```

With `-e docker` the tools run inside the container, so `--host` and `--port` are resolved from the
container's point of view.

`restore` runs `pg_restore` with `--clean --if-exists`: existing objects in the target database are
dropped before they are recreated.

# Passwords

The `-P, --password` flag is passed to the database tools as the `PGPASSWORD` environment variable,
never on their command line. With `-e docker` it is forwarded into the container with
`docker exec -e PGPASSWORD`. Without `-P`, the standard PostgreSQL mechanisms still work, such as a
`PGPASSWORD` set in your shell or a
[password file](https://www.postgresql.org/docs/current/libpq-pgpass.html).

# Commands

<!-- commands -->

- [`casker backup`](#casker-backup)
- [`casker backup list`](#casker-backup-list)
- [`casker connection -t <value> -h <value> -p <value> -U <value> -P <value> -d <value> -e <value> [-c <value>]`](#casker-connection--t-value--h-value--p-value--u-value--p-value--d-value--e-value--c-value)
- [`casker restore -t <value> -h <value> -p <value> -U <value> -P <value> -d <value> -e <value> [-c <value>] -f <value>`](#casker-restore--t-value--h-value--p-value--u-value--p-value--d-value--e-value--c-value--f-value)

## `casker backup`

Create a backup of the specified database connection and save it to the output directory

```
USAGE
  $ casker backup -t <value> -h <value> -p <value> -U <value> -d <value> -e <value> [-P <value>] [-c
    <value>] [-o <value>]

FLAGS
  -P, --password=<value>   Database password
  -U, --username=<value>   (required) Database username
  -c, --container=<value>  Docker container name
  -d, --database=<value>   (required) Database name
  -e, --execution=<value>  (required) Execution target (e.g., local, docker)
  -h, --host=<value>       (required) Database host
  -o, --outputDir=<value>  [default: ./backups] Output directory for the backup file
  -p, --port=<value>       (required) Database port
  -t, --type=<value>       (required) Database type (e.g., postgresql, mysql)

DESCRIPTION
  Create a backup of the specified database connection and save it to the output directory
```

## `casker backup list`

Retrieve list of n last backup results

```
USAGE
  $ casker backup list [-l <value>] [--all] [-s <value>] [-d <value>] [-j]

FLAGS
  -d, --driver=<value>  Filter by driver
  -j, --json            Output as JSON
  -l, --limit=<value>   [default: 10] Max backups to show
  -s, --status=<value>  Filter by status
      --all             Show all backups

DESCRIPTION
  Retrieve list of n last backup results
```

## `casker connection -t <value> -h <value> -p <value> -U <value> -P <value> -d <value> -e <value> [-c <value>]`

Test connection to target database

```
USAGE
  $ casker connection -t <value> -h <value> -p <value> -U <value> -P <value> -d <value> -e <value> [-c <value>]

FLAGS
  -P, --password=<value>   Database password
  -U, --username=<value>   (required) Database username
  -c, --container=<value>  Docker container name
  -d, --database=<value>   (required) Database name
  -e, --execution=<value>  (required) Execution target (e.g., local, docker)
  -h, --host=<value>       (required) Database host
  -p, --port=<value>       (required) Database port
  -t, --type=<value>       (required) Database type (e.g., postgresql, mysql)

DESCRIPTION
  Test connection to target database
```

## `casker restore -t <value> -h <value> -p <value> -U <value> -P <value> -d <value> -e <value> [-c <value>] -f <value>`

Restore database from a backup file

```
USAGE
  $ casker restore -t <value> -h <value> -p <value> -U <value> -P <value> -d <value> -e <value> [-c <value>]
    -f <value>

FLAGS
  -P, --password=<value>   Database password
  -U, --username=<value>   (required) Database username
  -c, --container=<value>  Docker container name
  -d, --database=<value>   (required) Database name
  -e, --execution=<value>  (required) Execution target (e.g., local, docker)
  -f, --filepath=<value>   (required) Backup file path
  -h, --host=<value>       (required) Database host
  -p, --port=<value>       (required) Database port
  -t, --type=<value>       (required) Database type (e.g., postgresql, mysql)

DESCRIPTION
  Restore database from a backup file
```

<!-- commandsstop -->

# Backup history

Every backup attempt, successful or failed, is recorded in a SQLite database named `casker.db` in
the user data directory of your operating system (or in `CASKER_DATA_DIR`, if set). Storage lives in
the workspace package [`@casker/backup-history`](packages/backup-history/README.md).

# Development

```sh
git clone https://github.com/StenSOn27/casker.git
cd casker
npm install
npm run build
node dist/bootstrap/bin/run.js --help
```

| Script                | Description                                                                  |
| --------------------- | ---------------------------------------------------------------------------- |
| `npm run build`       | Build `@casker/backup-history`, then compile the CLI into `dist`             |
| `npm run lint`        | Run ESLint                                                                   |
| `npm run format`      | Format the code with Prettier                                                |
| `npm run db:generate` | Generate a history migration with drizzle-kit (in `packages/backup-history`) |

## Tests

All test levels (unit, integration, integration-db, e2e) run with one command. It needs Docker
running:

```sh
npm run test:all
```

It creates `.env.test` from `.env.test.example` if the file is missing, starts the test PostgreSQL
container, builds the CLI, runs every test and then stops and removes the container, also when a
test fails.

| Script                  | Description                                                  |
| ----------------------- | ------------------------------------------------------------ |
| `npm test`              | Unit and integration tests, no Docker needed                 |
| `npm run test:all`      | Every test level against the Docker test database            |
| `npm run test:db:up`    | Start the test database only                                 |
| `npm run test:db:down`  | Stop the test database and delete its data                   |
| `npm run test:coverage` | Run the tests with a coverage report in `coverage/`          |
| `npm run mutation`      | Mutation testing with Stryker, see `docs/mutation-report.md` |

The usage, command and table of contents sections are generated by `oclif readme`, so do not edit
them by hand.

Architecture decisions are documented in [docs/adr](docs/adr).

# License

[MIT](LICENSE)
