<p align="center">
  <img width="100%" alt="SpinupMail, drawn as a paper flyer with tear-off email addresses" src=".github/assets/cover.webp" />
</p>

<p align="center">
  <a href="https://spinupmail.com"><img alt="SpinupMail Website" src="https://img.shields.io/badge/spinupmail.com-374151?labelColor=111827&logo=googlechrome&logoColor=white" /></a>
  <a href="https://spinupmail.com/docs"><img alt="SpinupMail Docs" src="https://img.shields.io/badge/Docs-475569?labelColor=111827&logo=gitbook&logoColor=white" /></a>
  <a href="https://deepwiki.com/ridvan/spinupmail"><img alt="DeepWiki" src="https://img.shields.io/badge/DeepWiki-374151?labelColor=111827&logo=data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACwAAAAyCAYAAAAnWDnqAAAAAXNSR0IArs4c6QAAA05JREFUaEPtmUtyEzEQhtWTQyQLHNak2AB7ZnyXZMEjXMGeK/AIi+QuHrMnbChYY7MIh8g01fJoopFb0uhhEqqcbWTp06/uv1saEDv4O3n3dV60RfP947Mm9/SQc0ICFQgzfc4CYZoTPAswgSJCCUJUnAAoRHOAUOcATwbmVLWdGoH//PB8mnKqScAhsD0kYP3j/Yt5LPQe2KvcXmGvRHcDnpxfL2zOYJ1mFwrryWTz0advv1Ut4CJgf5uhDuDj5eUcAUoahrdY/56ebRWeraTjMt/00Sh3UDtjgHtQNHwcRGOC98BJEAEymycmYcWwOprTgcB6VZ5JK5TAJ+fXGLBm3FDAmn6oPPjR4rKCAoJCal2eAiQp2x0vxTPB3ALO2CRkwmDy5WohzBDwSEFKRwPbknEggCPB/imwrycgxX2NzoMCHhPkDwqYMr9tRcP5qNrMZHkVnOjRMWwLCcr8ohBVb1OMjxLwGCvjTikrsBOiA6fNyCrm8V1rP93iVPpwaE+gO0SsWmPiXB+jikdf6SizrT5qKasx5j8ABbHpFTx+vFXp9EnYQmLx02h1QTTrl6eDqxLnGjporxl3NL3agEvXdT0WmEost648sQOYAeJS9Q7bfUVoMGnjo4AZdUMQku50McDcMWcBPvr0SzbTAFDfvJqwLzgxwATnCgnp4wDl6Aa+Ax283gghmj+vj7feE2KBBRMW3FzOpLOADl0Isb5587h/U4gGvkt5v60Z1VLG8BhYjbzRwyQZemwAd6cCR5/XFWLYZRIMpX39AR0tjaGGiGzLVyhse5C9RKC6ai42ppWPKiBagOvaYk8lO7DajerabOZP46Lby5wKjw1HCRx7p9sVMOWGzb/vA1hwiWc6jm3MvQDTogQkiqIhJV0nBQBTU+3okKCFDy9WwferkHjtxib7t3xIUQtHxnIwtx4mpg26/HfwVNVDb4oI9RHmx5WGelRVlrtiw43zboCLaxv46AZeB3IlTkwouebTr1y2NjSpHz68WNFjHvupy3q8TFn3Hos2IAk4Ju5dCo8B3wP7VPr/FGaKiG+T+v+TQqIrOqMTL1VdWV1DdmcbO8KXBz6esmYWYKPwDL5b5FA1a0hwapHiom0r/cKaoqr+27/XcrS5UwSMbQAAAABJRU5ErkJggg==&logoColor=white" /></a>
  <a href="https://github.com/ridvan/spinupmail/blob/main/LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/ridvan/spinupmail?labelColor=111827" /></a>
</p>

SpinupMail is an open-source temporary email app for teams. It runs in your own
Cloudflare account, receives mail on your own domains, and has a dashboard and
an API.

A hosted instance is at [app.spinupmail.com](https://app.spinupmail.com).

<img width="100%" alt="An inbox open in the SpinupMail dashboard" src=".github/assets/inbox.webp" />

<details>
<summary>More screenshots</summary>
<br />

<img width="100%" alt="Overview page with recent mail and address activity" src=".github/assets/overview.webp" />
<img width="100%" alt="Form for creating a new address" src=".github/assets/addresses.webp" />
<img width="100%" alt="Organization page" src=".github/assets/organization.webp" />

</details>

## Features

- Multiple domains
- Optional expiry and allowed sender domains per address
- Attachments, stored in R2
- Organizations and members
- API keys, a REST API and a TypeScript SDK
- Telegram notifications for new mail
- Browser extension for Chrome and Firefox, built from
  [`packages/extension`](packages/extension)

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/how-it-works-dark.svg" />
    <img width="100%" alt="Mail goes through Cloudflare Email Routing to a Worker, which stores it in D1 and R2 and serves it to the dashboard, the API, the browser extension and Telegram" src=".github/assets/how-it-works-light.svg" />
  </picture>
</p>

The backend uses Hono, Better Auth and Drizzle. The dashboard uses React and
shadcn/ui.

## Install

Requirements:

- A Cloudflare account with a domain on Cloudflare nameservers
- The Workers Paid plan, so
  [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/platform/pricing/)
  can deliver verification and password reset emails to anyone who signs up

Prompts for Claude Code, Codex or another coding agent:

<details>
<summary><b>Prompt: deploy to Cloudflare</b></summary>

```text
Help me deploy SpinupMail to my own Cloudflare account.

Use this checkout, or clone https://github.com/ridvan/spinupmail if we're not in
one. Start by reading installation.mdx, cloudflare-resources.mdx,
auth-secrets.mdx and deploy-routing.mdx in packages/landing/src/content/docs,
and packages/backend/wrangler.toml.example.

Then ask me for:
- the domain that will receive mail
- the hostnames for the API and the dashboard (suggest api. and app. on my domain)
- whether sign-ups should be limited to one company's email domain
- whether I want Google sign-in, which is optional

Check the domain's MX records. If it already gets mail, through another provider
or through Email Routing, stop and tell me before changing anything.

Have me run `wrangler login`, and check with me which Cloudflare account to use.

Show me what you're going to create on Cloudflare and wait for my OK.

Things that are easy to get wrong:
- The committed wrangler.toml is for the project's own deployment. Replace it
  with a copy of wrangler.toml.example and put my values in. Remove the
  example.com placeholders I don't need. If AUTH_ALLOWED_EMAIL_DOMAIN stays on
  example.com, nobody can sign up.
- Turnstile and Email Sending are both required for sign-up to work. So is
  CORS_ORIGIN, set to the dashboard's address.
- Email Sending needs the EMAIL_FROM domain onboarded, and the Workers Paid plan
  to reach people who aren't verified destination addresses in my account.
- If the EMAIL_FROM domain has no DMARC record, onboarding adds one with
  p=reject. Check for one first, and ask me whether other services send mail from
  that domain. If they do, suggest onboarding a subdomain instead.
- Generate BETTER_AUTH_SECRET and INTEGRATION_SECRET_ENCRYPTION_KEY yourself and
  pipe them straight into wrangler. For the Turnstile and Google secrets,
  give me the `wrangler secret put` command to run in my own terminal, so they
  never end up in this chat.
- The dashboard is a Pages project with its own name, different from the Worker's.
  Build it with the three VITE_ variables set. Create the project first with
  `wrangler pages project create <name> --production-branch main --force`, then
  upload `packages/frontend/dist` with `wrangler pages deploy`. When an agent
  leaves out --force, wrangler deploys a Worker instead and can overwrite the
  API.
- Email Sending, Turnstile, Email Routing and the custom domains need clicks in a
  browser. Walk me through them one at a time and wait for me after each.

Once it's live, have me sign up, make me an admin with the SQL from the
installation guide, and have me create an address and send it a real email.
We're done when that email is in the inbox.
```

</details>

<details>
<summary><b>Prompt: run locally</b></summary>

```text
Get SpinupMail running on this machine. It doesn't need a Cloudflare account.

Use this checkout, or clone https://github.com/ridvan/spinupmail if we're not in
one. Read packages/landing/src/content/docs/local-development.mdx and the
scripts in package.json.

- Use Node 26 and the pnpm version from package.json.
- Create packages/backend/.dev.vars and packages/frontend/.env from the guide,
  with the Turnstile test keys it lists. If either file is already there, leave
  it alone and tell me what's missing.
- Apply the local migrations, then start everything with `pnpm dev`.
- Verification emails aren't delivered locally. After I sign up, find the "Text:"
  file path in the backend's output and give me the link from that file.

Then have me create an organization and an address in the dashboard. Send a
message to it with the curl command from the guide, using the full address and a
new Message-ID, and check that it shows up in the inbox.
```

</details>

Manual steps are in the
[installation guide](https://spinupmail.com/docs/installation).

## SDK

```bash
pnpm add -D spinupmail
```

```ts
import { SpinupMail } from "spinupmail";

const spinupmail = new SpinupMail();

const inbox = await spinupmail.addresses.create({ acceptedRiskNotice: true });

await signUp(inbox.address); // your app

const email = await spinupmail.inboxes.waitForEmail({
  addressId: inbox.id,
  subjectIncludes: "verify",
});
```

Set `SPINUPMAIL_API_KEY` and `SPINUPMAIL_ORGANIZATION_ID`. `SPINUPMAIL_BASE_URL`
defaults to the hosted API.

See the [SDK readme](packages/sdk/README.md) and the
[REST API docs](https://spinupmail.com/docs/api-overview).

<details>
<summary><b>Prompt: add email tests to a project</b></summary>

```text
Use SpinupMail to test the emails this project sends.

Read the README of the `spinupmail` package on npm, then look at how our tests
are set up and which flows send email.

Pick the most important flow and write one end-to-end test for it. Create an
address, run the flow with it, wait for the email, follow the link or use the
code, and delete the address at the end even if the test fails.

Read SPINUPMAIL_API_KEY, SPINUPMAIL_ORGANIZATION_ID and SPINUPMAIL_BASE_URL from
the environment. Tell me where to put them, and keep the values out of git and
out of this chat.

Show me that test passing before you write any more.
```

</details>

## lite-router

[`lite-router`](packages/lite-router) is a standalone Worker that posts incoming
mail to a webhook as signed JSON. Attachments are sent as metadata only.

## Contributing

This repo doesn't accept pull requests.
[Open an issue](https://github.com/ridvan/spinupmail/issues) or fork it.
Development notes are in [CONTRIBUTING.md](CONTRIBUTING.md). Report security
issues through [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
