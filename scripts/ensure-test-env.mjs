// Creates .env.test from .env.test.example on a fresh clone. An existing .env.test is never touched.
import { copyFileSync, existsSync } from 'node:fs';

if (!existsSync('.env.test')) {
  copyFileSync('.env.test.example', '.env.test');
  console.log('.env.test was missing: created it from .env.test.example');
}
