# QRX — Prescription Manager

A medical prescription management platform for doctors, assistants, and admins. Patients can book appointments, doctors can manage queues and write digital prescriptions, and admins have a full control panel.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/rxmanager run dev` — run the frontend (port 3000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — auto-provisioned by Replit PostgreSQL; `SESSION_SECRET` — already set as a Replit Secret

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- **Frontend**: React + Vite + TailwindCSS v4 + shadcn/ui (`artifacts/rxmanager`)
- **Backend**: Express 5 + Drizzle ORM + PostgreSQL (`artifacts/api-server`)
- **Shared libs**: `lib/db`, `lib/api-spec`, `lib/api-zod`, `lib/api-client-react`, `lib/object-storage-web`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Default seed users

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@qrx.com.bd` | `admin123` |
| Doctor | `amir@example.com` | `doctor123` |
| Patient | `patient@example.com` | `patient123` |

## Where things live

- DB schema: `lib/db/src/schema/`
- API contract (OpenAPI): `lib/api-spec/openapi.yaml`
- Generated hooks: `lib/api-client-react/src/generated/`
- Generated Zod schemas: `lib/api-zod/src/generated/`
- API routes: `artifacts/api-server/src/routes/`
- Frontend pages: `artifacts/rxmanager/src/pages/`
- Theme/CSS: `artifacts/rxmanager/src/index.css`

## Architecture decisions

- OpenAPI-first: all API contracts live in `lib/api-spec/openapi.yaml`; never hand-write types the codegen produces
- Theme colors are stored in admin app settings and injected at runtime via `ThemeColorInjector` (hex → HSL CSS vars)
- Bangla font: Unicode Kalpurush (self-hosted in `public/fonts/`)
- Object storage managed via `lib/object-storage-web` and GCS in the API server

## Product

Multi-role medical platform: patients book appointments and receive digital prescriptions; doctors manage queues, write Rx, chat, and set availability; assistants handle queue workflow; admins control all settings, users, content, and subscriptions.

## User preferences

- Keep existing project structure — do not restructure or migrate unless explicitly asked.
- Bangla font: use Unicode Kalpurush (self-hosted), NOT SutonnyMJ.

## Gotchas

- After any OpenAPI spec change, always run codegen before touching frontend code
- `pnpm run typecheck:libs` must succeed before artifact typechecks will see fresh lib declarations
- API server `dev` script rebuilds on every start (esbuild); not hot-reload
- PORT and BASE_PATH env vars are injected by the artifact workflow (artifact.toml `[services.env]`); don't pass them manually
