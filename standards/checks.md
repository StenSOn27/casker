# Перелік перевірок

## pre-commit

- `npx lint-staged` (лінтер, форматер)
- `npm run build` (збірка)
- `npm test` (тести)

## commit-msg

- npx --no -- commitlint --edit $1 (перевірка щоб коміти писались стандартизовано)

## CI (`.github/workflows/node.js.yml`)

Запускається при push у `main` та pull request у `main`, на Node.js 22.x і 24.x.

1. `npm ci`
2. `npm run build --if-present`
3. `npm run lint`
4. `npm run format:check`
5. `npm test`
