# Tests

`npm test` (in `web/`) builds the app and runs everything. It never touches the real database:
the end-to-end tests run a production build against a throwaway local database in `web/.testdb`.

| Suite | File | What it checks |
|---|---|---|
| Unit | `tests/unit/*.test.ts` | input validation, signed cookie, money/status rules |
| Database | `tests/e2e/database.test.mjs` | every foreign key indexed, hot queries use indexes, unique rules, parameterised SQL |
| Functional | `tests/e2e/functional.test.mjs` | sessions, attendance, payments, export, match days, Pick XI, admin |
| Security | `tests/e2e/security.test.mjs` | headers/CSP, cookie flags, locks on every write, forged cookies, password change sign-out, wrong-password limit, open redirects, CSRF |
| Penetration | `tests/e2e/penetration.test.mjs` | SQL injection, XSS, oversized/odd input, smuggled ids, huge passwords |
| Performance | `tests/e2e/performance.test.mjs` | page times and sizes with a 12,000-row club, 20 users at once, save speed, caching |

`npm test -- --no-build` reuses the last build; `npm test -- tests/e2e/security.test.mjs` runs one file.
`npm run test:unit` runs only the fast unit tests.
