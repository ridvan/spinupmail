# Contributing

This repo doesn't accept pull requests. Open an
[issue](https://github.com/ridvan/spinupmail/issues) for bugs and ideas, or fork
the repo.

To set up, follow the
[local development guide](packages/landing/src/content/docs/local-development.mdx),
then run `pnpm dev`.

## Packages

| Package       | What it is                                                  |
| ------------- | ----------------------------------------------------------- |
| `backend`     | The Worker: API, auth and incoming mail                     |
| `frontend`    | The dashboard                                               |
| `extension`   | Browser extension                                           |
| `sdk`         | TypeScript SDK, published as `spinupmail`                   |
| `lite-router` | Standalone Worker that forwards mail to a webhook           |
| `landing`     | spinupmail.com and the docs                                 |
| `contracts`   | API schemas shared by the backend and its clients           |
| `email-html`  | Email HTML sanitizing shared by the backend and its clients |
| `e2e`         | Playwright tests                                            |

## Backend

Each feature has a folder in `packages/backend/src/modules`. Shared helpers are
in `shared`, middleware is in `app`, and auth and the database client are in
`platform`.

Import from other folders with the `@/` alias, for example `@/shared/env`. Use
`./` for files in the same folder.

Change the database through the schema and let Drizzle write the migration:

```bash
pnpm db:generate
pnpm db:migrate:dev
```

Please don't edit generated migrations by hand.

## Checks

```bash
pnpm check
```

`pnpm test:ci` runs everything CI does, including the end-to-end tests.

Add a line to `CHANGELOG.md` if people running SpinupMail will notice the
change.

## Releases

SpinupMail and the SDK are released separately. Wait for CI to pass on `main`
before tagging either one.

For SpinupMail, push a version tag and create a GitHub release from the
changelog:

```bash
git tag -a v0.1.0 -m "SpinupMail v0.1.0"
git push origin v0.1.0
```

For the SDK, update the version in `packages/sdk/package.json`, then push a
matching `sdk-v` tag. The publish workflow checks that the two match and
publishes to npm.

```bash
git tag -a sdk-v0.1.1 -m "spinupmail SDK v0.1.1"
git push origin sdk-v0.1.1
```
