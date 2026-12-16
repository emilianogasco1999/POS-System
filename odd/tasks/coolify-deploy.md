# Coolify VPS Deployment — QA and Production (`sslip.io`)

Objective: prepare the pnpm monorepo (`@tano/api`, `@tano/web`, `@tano/shared`) for deployment to a DonWeb VPS running Coolify with isolated `qa` and `production` environments over `sslip.io`, and update `.env.example`.
Branch: `feat/coolify-deploy` · Delivery: `ask-on-risk` · Forecast: ~340 authored lines · Runner: Vitest (`apps/api`), `pnpm typecheck`, `pnpm --filter @tano/web build`.

## Specs

- **S1 Environment template alignment.** Request verbatim: `"Ademas actualiza .env.example"`. `.env.example` reflects the actual schema in `apps/api/src/config/env.ts` and `apps/web`, removes obsolete `BETTER_AUTH_*` keys, and documents `TRUST_PROXY`, `COOKIE_SECURE`, `PUBLIC_API_URL`, `MP_CREDENTIALS_KEY`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO_EMAIL`, and `NEXT_PUBLIC_API_URL` (local vs same-origin Coolify/`sslip.io`).
- **S2 Reverse-proxy, cookie, CORS, and health readiness for Coolify + `sslip.io`.** Request verbatim: `"No tengo un dominio propio, usaremos sslip.io"` and `"luego realiza las configuraciones"`.
  - `env.ts` parses `TRUST_PROXY` (non-negative integer, default `0`) and `COOKIE_SECURE` (`"true"` / `"false"`, optional; defaults to `NODE_ENV === "production"`).
  - `createApp()` applies `app.set('trust proxy', trustProxy)` when `trustProxy > 0` so `express-rate-limit` uses real client IPs behind Coolify's Traefik proxy, and supports comma-separated `CORS_ORIGIN` entries.
  - Session cookies (`tano_session`, `tano_platform`) resolve `secure` from `COOKIE_SECURE ?? (NODE_ENV === 'production')`, allowing HTTPS by default and explicit HTTP fallback if `sslip.io` hits Let's Encrypt rate limits.
  - Health endpoint responds on both `/healthz` (container probe) and `/api/healthz` (external probe under same-origin `/api` path routing).
- **S3 Frontend standalone build and same-origin API base URL.** Request verbatim: `"Vamos a hacer el despliegue de la app en mi vps de coolify, necesito que me ayudes a realizarlo el paso a paso. Ten en cuenta que quiero armar un ambiente de QA y uno de produccion"`.
  - `apps/web/next.config.ts` enables `output: 'standalone'` with monorepo `outputFileTracingRoot` so the container image serves `@tano/web` without a full workspace `node_modules`.
  - API clients (`api.client.ts`, `platform.ts`, `app/m/[slug]/page.tsx`) normalize `NEXT_PUBLIC_API_URL` (stripping trailing slashes, preserving `""` for same-origin `/api/...` on a single `sslip.io` host per environment, and defaulting to `http://localhost:4000` when unset in local development).
- **S4 Production/QA containerization and Coolify runbook.**
  - `.dockerignore` excludes local `.env*`, `node_modules`, build caches, and non-runtime directories so `dotenv.config({ override: true })` never overrides Coolify environment variables.
  - `apps/api/Dockerfile` + `apps/api/docker-entrypoint.sh` build `@tano/shared` and `@tano/api`, generate Prisma Client, run `prisma migrate deploy` on startup, expose `/healthz` healthcheck on port `4000`, and keep `prisma/` scripts runnable for `db:seed:demo` (QA) and `platform:create-admin` (QA & Production).
  - `apps/web/Dockerfile` builds `@tano/shared` and `@tano/web` standalone with `ARG NEXT_PUBLIC_API_URL=""` and runs as a non-root user on port `3000`.
  - `docs/deploy-coolify.md` documents the exact step-by-step Coolify setup for `qa` (`develop` branch) and `production` (`main` branch) over `sslip.io`.

## Tasks

| ID | Specs | Description | Route | Status | Commit / Evidence |
|---|---|---|---|---|---|
| T1 | S2 | API reverse-proxy, `COOKIE_SECURE`, multi-origin CORS, and `/api/healthz` with RED/GREEN tests | inline (no writer trigger; high-risk items 2 & 5) | done (RED 7/10 -> GREEN 26/26; Risk: items 2 & 5) | `70e8606` |
| T2 | S1, S3, S4 | Next.js standalone + same-origin URL helper, Dockerfiles, `.dockerignore`, `.env.example`, and Coolify guide | inline (no writer trigger; high-risk item 5) | done (`pnpm typecheck`, `next build` 19/19; Risk: item 5) | `8b24316` |
| T3 | S1–S4 | Independent verification of high-risk commits (items 2 & 5) | delegated read-only verifier | done (S1–S3 met; S4 offline/clean-env verified, live `docker build` pending VPS/daemon; 0 blockers; Corepack & `.dockerignore` advisories applied) | verified |

## Log

- **L1 (2026-12-16, user):** "Vamos a hacer el despliegue de la app en mi vps de coolify, necesito que me ayudes a realizarlo el paso a paso. Ten en cuenta que quiero armar un ambiente de QA y uno de produccion"
- **L2 (2026-12-16, user):** "No tengo un dominio propio, usaremos sslip.io
Ademas actualiza .env.example
luego realiza las configuraciones"
- **L3 (2026-12-16):** Architecture rationale: `sslip.io` is on the Public Suffix List, so separate `sslip.io` hosts for Web and API would drop `SameSite=Lax` cookies (`tano_session`, `tano_platform`) on XHR/fetch. Using one `sslip.io` hostname per environment (`web` at `/`, `api` at `/api` with Coolify Strip Prefixes disabled, `NEXT_PUBLIC_API_URL=""`) keeps all requests same-origin and halves Let's Encrypt certificate requests. `COOKIE_SECURE` defaults to `NODE_ENV === 'production'` and permits an explicit `false` fallback only if `sslip.io` hits Let's Encrypt global rate limits and must run over HTTP temporarily.
- **L4 (2026-12-16):** Verification evidence: full `@tano/api` suite 369/369 passed (42 files), `pnpm typecheck` green across workspace, `next build` standalone verified (19/19 routes). Independent verifier (`odd-verifier`) confirmed 0 blockers across S1–S4, verified `.env.example` passes `envSchema.safeParse`, and surfaced two non-blocking advisories (`COREPACK_HOME="/pnpm/corepack"` for non-root Coolify terminal commands and `**/.env*` recursive patterns in `.dockerignore`), both applied. Live `docker build` will run on Coolify VPS (local Docker daemon is stopped).
