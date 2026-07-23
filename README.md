# Yusentro Desktop

Electron desktop client for **Yusentro** (PersolHR-compatible). Users pick a company workspace, sign in with Supabase Auth, and land in either the **employee** self-service shell or the **HR manager** shell based on their tenant role.

## Stack

- **Electron** + **Electron Forge** (packaging)
- **Vite** (main, preload, and renderer builds)
- **Supabase** (`@supabase/supabase-js`) for auth and data
- Vanilla JS modules (no React/framework in the renderer)

## Prerequisites

- Node.js 18+ (recommended)
- npm
- A Supabase project shared with PersolHR (same URL / anon key)
- Database grants/RLS applied for desktop PostgREST access (see [Supabase setup](#supabase-setup))

## Quick start

```bash
npm install
cp .env.example .env
# Edit .env with your Supabase URL and anon key
npm start
```

### Environment

Copy `.env.example` to `.env`:

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Yes | Supabase anon (public) key |
| `VITE_TENANT_SLUG` | No | Prefill / auth fallback only — does **not** skip the workspace screen |

Workspace slug is the same as the PersolHR subdomain (e.g. `acme` for `acme.…`). After the user chooses a workspace in the app, it is saved in `localStorage` under `yusentro.tenant.slug`.

## Scripts

| Command | Description |
|---|---|
| `npm start` | Run the app in development (Forge + Vite) |
| `npm run package` | Package the app without installers |
| `npm run make` | Build platform installers (Squirrel, zip, deb, rpm) |
| `npm run publish` | Publish via Forge |
| `npm run lint` | Placeholder (no linter configured yet) |

## Auth & routing

1. **Workspace** — enter company workspace ID (slug).
2. **Login** — email / password via Supabase Auth.
3. **Membership check** — user must have an `ACTIVE` or `INVITED` row in `tenant_memberships` for that tenant.
4. **Shell** — role maps to UI:
   - **HR shell:** `OWNER`, `HR_ADMIN`, `PAYROLL_ADMIN`, `MANAGER`, `RECRUITER`, `AUDITOR`
   - **Employee shell:** `EMPLOYEE`, `TEAM_LEADER`, and any other non-HR role

Sign-out keeps the saved workspace and returns to login when a slug is already stored.

## App surfaces

### Employee shell (`src/employee/`)

ESS-style portal: dashboard, profile, announcements, attendance, leave, payslips, documents, plus engagement (feed, recognition, points, badges, rewards, EOTM, quiz, surveys).

### HR shell (`src/hr/`)

Admin-oriented nav aligned with PersolHR HR modules: overview, employee portal pages, people (employees, org, attendance/leave admin, requests), payroll, recruitment, and related admin flows.

## Project layout

```
├── index.html                 # Auth + shell mount points
├── forge.config.js            # Electron Forge + Vite plugin
├── vite.*.config.mjs          # Main / preload / renderer Vite configs
├── supabase/
│   └── desktop-auth-grants.sql  # Grants + RLS for desktop authenticated role
└── src/
    ├── main.js                # Electron main process
    ├── preload.js             # Preload (context isolation)
    ├── renderer.js            # Auth UI, workspace flow, shell routing
    ├── index.css
    ├── lib/                   # Supabase clients & domain APIs
    ├── employee/              # Employee shell pages + nav
    └── hr/                    # HR shell pages + nav
```

Shared data access lives in `src/lib/` (e.g. `auth.js`, `tenant.js`, `hr-payroll.js`, `announcements.js`). UI pages import those modules; they do not talk to Electron Node APIs directly.

## Supabase setup

PersolHR often uses Prisma with a direct DB role. The desktop app uses the **anon key + user JWT** (`authenticated` role) through PostgREST, so schema grants and RLS must exist.

1. Open **Supabase Dashboard → SQL Editor**.
2. Run [`supabase/desktop-auth-grants.sql`](supabase/desktop-auth-grants.sql) against the same project as `VITE_SUPABASE_URL`.
3. Confirm login works with a user that has a valid `tenant_memberships` row for your workspace slug.

If you see `permission denied for schema public` or similar, the grants script has not been applied (or was applied to the wrong project).

## Security notes

- Renderer runs with `contextIsolation: true` and `nodeIntegration: false`.
- Never commit `.env` (it is gitignored). Use `.env.example` as the template.
- Prefer the anon key only; do not put service-role keys in the desktop app.

## License

MIT
