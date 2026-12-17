# Deploying POS-System on Coolify (`qa` + `production` with `sslip.io`)

This guide covers deploying the monorepo (`@tano/api` + `@tano/web` + PostgreSQL 16) to a single VPS running Coolify v4, with isolated `qa` and `production` environments using `sslip.io` domains.

---

## 1. Architecture Overview (`sslip.io` Same-Origin Routing)

`sslip.io` is listed on the browser Public Suffix List (PSL). If `@tano/web` and `@tano/api` used separate `sslip.io` subdomains, browsers would treat them as **cross-site** and drop the `SameSite=Lax` session cookies (`tano_session` and `tano_platform`).

To keep cookies first-party, avoid cross-origin issues, and halve Let's Encrypt certificate requests, each environment shares **one `sslip.io` hostname** via Traefik path routing:

| Environment | Git Branch | Web (`/` -> port `3000`) | API (`/api` -> port `4000`, Strip Prefixes **OFF**) |
|---|---|---|---|
| `qa` | `develop` | `https://tano-qa.<VPS-IP>.sslip.io` | `https://tano-qa.<VPS-IP>.sslip.io/api` |
| `production` | `main` | `https://tano.<VPS-IP>.sslip.io` | `https://tano.<VPS-IP>.sslip.io/api` |

>Replace `<VPS-IP>` with your DonWeb VPS public IPv4 using dashes or dots (for example `tano-qa.203-0-113-10.sslip.io`).

---

## 2. Pre-Flight Check on the DonWeb VPS

Before running simultaneous Next.js builds on the VPS, SSH into the server and check available RAM and swap:

```bash
nproc && free -h && df -h /
```

If the VPS has **4 GB of RAM or less** and **0 B of swap**, add a 2 GB swap file once so Next.js monorepo builds never trigger the Linux OOM killer against PostgreSQL:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## 3. Branch Strategy

- `develop` -> auto-deploys to **`qa`**
- `main` -> auto-deploys to **`production`**

Create and push `develop` from `main` once the deployment commits are merged:

```bash
git checkout main
git checkout -b develop
git push -u origin develop
```

---

## 4. Coolify Project & Environment Setup

1. In Coolify, go to **Projects** -> **+ Add** -> name it `tano-pos`.
2. Open `tano-pos`. Coolify creates a `production` environment by default.
3. Click **+ Add** to create a second environment named `qa`.

Repeat sections **5**, **6**, and **7** inside **`qa` first** (branch `develop`), verify everything works, and then repeat inside **`production`** (branch `main`).

---

## 5. Step A — Create PostgreSQL 16 Database

Inside the target environment (`qa` or `production`):

1. Click **+ New** -> **Database** -> **PostgreSQL**.
2. Set **Image** to `postgres:16-alpine` (matching local development).
3. Name it `tano-db-qa` (in `qa`) or `tano-db-prod` (in `production`).
4. Leave **Make it publicly available** **UNCHECKED** (only containers on Coolify's internal network can reach port `5432`).
5. For `qa`, open **Limits** and cap memory (for example `256M`) so QA can never starve Production.
6. Click **Start** and copy the **Postgres URL (internal)** (`postgresql://postgres:<password>@<container-id>:5432/postgres`).
7. **Production mandatory:** open **Scheduled Backups**, enable daily backups (and connect an external S3/R2/Backblaze destination under **S3 Storages**), and test restoring once before onboarding live customers.

---

## 6. Step B — Create `@tano/api` Application

Inside the same environment:

1. Click **+ New** -> **Application** -> connect your GitHub repository (GitHub App or Deploy Key).
2. Configure **General**:
   - **Name**: `tano-api-qa` (or `tano-api-prod`)
   - **Branch**: `develop` (for `qa`) or `main` (for `production`)
   - **Build Pack**: `Dockerfile`
   - **Base Directory**: `/`
   - **Dockerfile Location**: `/apps/api/Dockerfile`
   - **Ports Exposes**: `4000`
3. Configure **Domains & Proxy (CRITICAL)**:
   - Set **Domains** to:
     - QA: `https://tano-qa.<VPS-IP>.sslip.io/api`
     - Prod: `https://tano.<VPS-IP>.sslip.io/api`
   - Go to **Advanced** and **UNCHECK `Strip Prefixes`**! Express routes literally start with `/api/...`; if Traefik strips `/api`, requests will `404`.
4. Configure **Healthcheck**:
   - The Dockerfile already defines an internal `HEALTHCHECK` against `http://127.0.0.1:4000/healthz`. If enabling Coolify's UI healthcheck as well, set path `/healthz` and port `4000`.
5. Configure **Environment Variables** (Runtime, **not** Build Variables):

   ```env
   NODE_ENV=production
   PORT=4000
   TRUST_PROXY=1
   DATABASE_URL=<paste internal Postgres URL from Step A>?schema=public
   CORS_ORIGIN=https://tano-qa.<VPS-IP>.sslip.io
   PUBLIC_API_URL=https://tano-qa.<VPS-IP>.sslip.io
   ```

   *(In `production`, replace `tano-qa` with `tano`. Add `MP_CREDENTIALS_KEY`, `RESEND_API_KEY`, `MAIL_FROM`, and `CONTACT_TO_EMAIL` when ready — generate `MP_CREDENTIALS_KEY` via `openssl rand -base64 32`, using distinct keys per environment.)*

   >**Let's Encrypt `sslip.io` rate-limit fallback:** Because `sslip.io` is shared globally across Coolify users, Let's Encrypt occasionally throttles new `*.sslip.io` TLS certificates. If HTTPS fails with an ACME rate-limit error in Traefik logs, temporarily change your domains to `http://...` on both `api` and `web`, update `CORS_ORIGIN` / `PUBLIC_API_URL` to `http://...`, and add `COOKIE_SECURE=false` to `api` until you attach a custom domain or the rate-limit window resets. **Never leave `COOKIE_SECURE=false` once HTTPS is active.**

6. Click **Deploy**. On boot, `docker-entrypoint.sh` automatically runs `prisma migrate deploy` before starting Express.
7. Verify external routing: open `https://tano-qa.<VPS-IP>.sslip.io/api/healthz` and confirm `{"status":"ok","service":"@tano/api"}`.

---

## 7. Step C — Create `@tano/web` Application

Inside the same environment:

1. Click **+ New** -> **Application** -> select the same GitHub repository.
2. Configure **General**:
   - **Name**: `tano-web-qa` (or `tano-web-prod`)
   - **Branch**: `develop` (for `qa`) or `main` (for `production`)
   - **Build Pack**: `Dockerfile`
   - **Base Directory**: `/`
   - **Dockerfile Location**: `/apps/web/Dockerfile`
   - **Ports Exposes**: `3000`
3. Configure **Domains**:
   - QA: `https://tano-qa.<VPS-IP>.sslip.io`
   - Prod: `https://tano.<VPS-IP>.sslip.io`
4. Configure **Environment Variables**:
   - `NEXT_PUBLIC_API_URL` defaults to `""` (same-origin `/api/...`) in `apps/web/Dockerfile`, so no variable is required for same-origin `sslip.io` routing. If you later move the API to a dedicated custom subdomain (`https://api.yourdomain.com`), set `NEXT_PUBLIC_API_URL=https://api.yourdomain.com` and check **Build Variable**.
5. Click **Deploy**.

---

## 8. Step D — Bootstrap Initial Users & Demo Data

Run these commands inside the running `tano-api` container (via `docker exec` over SSH on the VPS, or in Coolify's container **Terminal** tab, which opens in `/app/apps/api`). Invoke `./node_modules/.bin/tsx` directly so `pnpm@11` does not attempt a workspace dependency check against `/app`:

### Both `qa` and `production`: create your SuperAdmin (`/platform/login`)

```sh
PLATFORM_ADMIN_PASSWORD='choose-a-strong-10+-char-password' \
  ./node_modules/.bin/tsx prisma/create-platform-admin.ts --email admin@yourdomain.com --name "Admin"
```

### `qa` ONLY (never run in `production`): load demo businesses

```sh
./node_modules/.bin/tsx prisma/seed-demo.ts
```

---

## 9. Migrating Later to a Custom Domain

When you purchase a domain (`yourdomain.com`):

1. Add DNS `A` records pointing `app`, `qa` (and optionally `api`, `qa-api`) to your DonWeb VPS IP.
2. Update **Domains** in Coolify (`https://app.yourdomain.com` on `web`, `https://app.yourdomain.com/api` with `Strip Prefixes` OFF on `api` — or `https://api.yourdomain.com` if you rebuild `web` with `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`).
3. Update `CORS_ORIGIN` and `PUBLIC_API_URL` on `api`, remove `COOKIE_SECURE=false` if it was set, and click **Redeploy**.
