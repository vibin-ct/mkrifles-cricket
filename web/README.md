# MK Rifles — club app (PWA)

The new mobile-first version of the Nets & Team manager. It is a Next.js web app that installs on a phone's
home screen like an app (no App Store needed) and uses the **same Supabase database** as the Streamlit app,
so both can run side by side until you switch over.

## Run it on your computer (demo data)

Needs Node.js 20+ (`winget install --id OpenJS.NodeJS.LTS --source winget`).

```powershell
cd web
npm install
Copy-Item .env.example .env.local      # then set NETS_PASSWORD / ADMIN_PASSWORD to test values
npm run seed:local                     # makes a demo database in .localdb (never touches Supabase)
npm run dev                            # open http://localhost:3000
```

## Put it online (Vercel, free)

1. Sign in at vercel.com with GitHub and **Add New → Project** → pick this repository.
2. **Root Directory**: `web`. Framework: Next.js (detected).
3. **Environment variables**:
   - `DATABASE_URL` — Supabase → Project Settings → Database → Connection string → **Transaction pooler**
     (port 6543). Same database as the Streamlit app.
   - `SESSION_SECRET` — a long random string (e.g. from a password generator).
   - `ADMIN_PASSWORD` — recovery password that always opens Admin.
   - Optional: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `DRIVE_FOLDER_ID`
     (see `../docs/google-drive-setup.md`).
4. Deploy. Passwords already set in the Streamlit app keep working — they live in the database.

## Install on a phone

- **iPhone**: open the link in Safari → Share → **Add to Home Screen**.
- **Android**: open in Chrome → ⋮ → **Install app**.

## Where things are

| Path | What |
| --- | --- |
| `app/nets` | Sessions, attendance & payments, dashboard (committee, Nets password) |
| `app/team` | Match days, Pick XI, appearances (captains) |
| `app/admin` | Teams, players, tournaments, passwords (Admin password) |
| `app/actions.ts` | Every save/change, each checks the right password first |
| `lib/rules.ts` | Payment rules: only players who attended owe the fee |
| `lib/db.ts` | Supabase in production, PGlite for the local demo |
