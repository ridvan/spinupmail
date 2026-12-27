# SpinupMail

Open-source temporary email app for teams, running on Cloudflare Workers. pnpm
monorepo on Node 26. [CONTRIBUTING.md](CONTRIBUTING.md) lists the packages and
the release steps.

## Production

`packages/backend/wrangler.toml` is the config of the live deployment, not a
sample. Run these only when the user asks for that exact action:

- `wrangler deploy` and every `deploy` script. `pnpm deploy:backend` also applies
  migrations to the production database.
- `pnpm db:migrate:prod` and `pnpm db:studio:prod`
- any `wrangler` command with `--remote`, and `wrangler secret`
- pushing a `v*` or `sdk-v*` tag; an `sdk-v*` tag publishes to npm

Keep the values in `.dev.vars` and `.env` files out of output and commits.

## Commands

Run from the repo root:

```bash
pnpm install
pnpm db:migrate:dev      # apply migrations to the local database
pnpm dev                 # backend on 8787, dashboard on 5173
pnpm check               # format, lint and types; add --fix to autofix
pnpm typecheck:backend   # also: frontend, extension, sdk, landing, email-html, lite-router
```

Run one test file, optionally with `-t "name"`:

```bash
pnpm -C packages/backend test:unit tests/unit/shared-env.test.ts
pnpm -C packages/backend test:integration:workers tests/integration/large-lists.workers.test.ts
pnpm -C packages/frontend test:component src/tests/routes.test.tsx
```

Before you call a change done, run `pnpm check`, the typecheck of each package
you touched, and the tests that cover the change. `pnpm check` prints a few
existing React effect warnings; don't add new ones. `pnpm test:ci` runs
everything, including Playwright, so keep it for wide changes.

## Tooling

- Vite+ (`vp`) replaces ESLint, Prettier, Husky and the plain Vite and Vitest
  commands. Lint and format rules are in the root `vite.config.ts`; don't add
  separate config files for them.
- Import test helpers from `vite-plus/test`, not `vitest`.
- Shared tool versions (`vite`, `vitest`, `vite-plus`) are in the catalog in
  `pnpm-workspace.yaml`. Reference them as `catalog:`.

## TypeScript

- Unsafe casts, `any` and non-null assertions (`x!`) fail lint. Parse unknown data (JSON, database rows,
  API responses) with a Zod schema and infer the type from it.
- In tests, build partial mocks with `fromPartial` from
  `@total-typescript/shoehorn` instead of casting.
- Fix the cause of a lint error. If a disable comment is unavoidable, limit it to
  one line and one rule.

## API contracts

`packages/contracts` is the only definition of API shapes and address rules.
Import from it instead of redeclaring types or limits.

The dashboard and SDK reject responses that don't match these schemas, and the
schemas are bundled into the published SDK. Tightening or removing a field can
break SDK versions already in use, so point it out to the user.

## Backend

Paths here are relative to `packages/backend`.

- A module's router validates input and calls its service. Services take typed
  input and don't parse it again. If the module has a `repo.ts`, put new queries
  there.
- Use `@/` to import from another folder and `./` within the same one.
- New `/api` routes are not protected by default. Add `requireAuth`, and
  `requireOrganizationScope` for organization data, in `src/index.ts`. Filter
  queries by the `organizationId` from the request context.
- D1 allows 100 bound parameters per query. Use `inList()` from
  `@/platform/db/in-list` instead of Drizzle's `inArray()` when the list length
  depends on data or the request.
- Use `batch()` for writes that must succeed together.
- In the inbound email handler, throw on temporary failures so the sender
  retries. `message.setReject()` bounces the mail for good, so use it only for
  mail that can never be delivered. After the email is stored, follow-up work
  must not throw, or the retry creates a duplicate.
- `emails_search` is a virtual table that Drizzle's schema doesn't know about.
  Inserts are written by hand in `inbound-email/repo.ts`, and a trigger handles
  deletes.

### Database changes

1. Edit `src/db/*.schema.ts`.
2. Run `pnpm db:generate`, then `pnpm db:migrate:dev`.

For SQL that Drizzle can't express, such as triggers or data fixes, create an
empty migration with
`pnpm -C packages/backend db:generate --custom --name <name>` and write it
there. Never edit a migration that is already committed.

### New environment variable

Read it through a helper in `src/shared/env.ts` that supplies the default. Add
it to `src/env.d.ts`, `wrangler.toml.example` and the docs in
`packages/landing/src/content/docs`. If you change `wrangler.toml`, run
`pnpm cf-typegen`, and check whether `wrangler.e2e.toml` needs the same change.

## Email HTML

Received HTML is hostile input. Sanitizing and remote content blocking are in
`packages/email-html`, shared by the backend, dashboard and extension. Fix
problems there, with a test, and not in one client.

## Frontend and extension

- UI components are shadcn/ui on Base UI, not Radix, so compose with `render`
  instead of `asChild`.
- In the dashboard (`packages/frontend`), import icons from `@/lib/hugeicons`. A
  new icon needs a line in both `hugeicons.js` and `hugeicons.d.ts`.
- Prefer derived values and event handlers to `useEffect`; lint warns about
  effects that aren't needed.

## Tests

| What you're testing                     | Where                                                      |
| --------------------------------------- | ---------------------------------------------------------- |
| Backend logic with fakes                | `packages/backend/tests/unit/*.test.ts`                    |
| SQL, cascades, transactions, R2, Queues | `packages/backend/tests/integration/*.workers.test.ts`     |
| App wiring in Node                      | `packages/backend/tests/integration/*.integration.test.ts` |
| Dashboard logic                         | `*.test.ts` in `packages/frontend/src`                     |
| Dashboard components, in jsdom          | `*.test.tsx` in `packages/frontend/src`                    |
| Full user flows                         | `packages/e2e/tests/*.spec.ts`                             |

- Unit tests use fake databases, so they can't catch SQL mistakes. Cover query
  changes with a workers test, which runs the real migrations.
- `pnpm test:e2e` starts its own servers on ports 8788 and 4173 with an empty
  database. It can run next to `pnpm dev`.

## Local app

- Setup, env files and a `curl` command that delivers a test email are in
  `packages/landing/src/content/docs/local-development.mdx`.
- Account emails aren't sent locally. The backend prints a `Text:` file path;
  the verification link is in that file.

## Library guides

`.agents/skills/<name>/SKILL.md` has reference material for the main libraries.
Read the matching one before larger work with that library: `hono`,
`better-auth-best-practices`, `workers-best-practices`, `durable-objects`,
`wrangler`, `shadcn`, `wxt-browser-extensions`.

## Generated files

Don't edit these by hand:

| File                                         | Regenerate with                            |
| -------------------------------------------- | ------------------------------------------ |
| `packages/backend/drizzle/meta/`             | `pnpm db:generate`                         |
| `packages/backend/src/db/auth.schema.ts`     | `pnpm auth:update`                         |
| `packages/backend/worker-configuration.d.ts` | `pnpm cf-typegen`                          |
| `packages/landing/src/routeTree.gen.ts`      | `pnpm dev:landing` or `pnpm build:landing` |

## Commits and docs

- Use Conventional Commits, with a scope when one package is affected:
  `fix(backend): …`. Mark breaking changes with `!`. Explain why in the body.
- Add a line under `[Unreleased]` in `CHANGELOG.md` when people running
  SpinupMail will notice the change. Start it with `**Breaking:**` if they have
  to act before upgrading.
- Update the docs in `packages/landing/src/content/docs` in the same change as
  the behavior they describe. Page headings and search text are repeated in
  `packages/landing/src/components/docs/content/docs-content.ts`; keep them in
  sync.
- The repo doesn't take outside pull requests. Don't open one on
  `ridvan/spinupmail` unless the user asks.
