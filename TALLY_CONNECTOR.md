# Tally Monitoring — Admin Dashboard + Connector Agent

Admin-only portal at **`/tallydashboard`** that monitors each branch's live TallyPrime
data. Reaches remote branches through a small **connector agent** that runs inside the
existing Electron app on each branch PC (no separate install).

---

## Components

| Area | Path | Role |
|---|---|---|
| Admin login + credential | `backend` `tally_admins` (Firestore) | bcrypt-hashed admin login (`admin@mail.com`) |
| API + relay | `backend/src/services/tallyRelay.js`, `controllers/tallyController.js`, `routes/tallyRoutes.js`, `services/tallyService.js`, `middlewares/tallyAuthMiddleware.js` | Auth, WebSocket relay, Tally reads |
| Per-branch config | `backend` `tally_connectors` (Firestore) | Optional direct Tally address per branch (LAN mode) |
| Dashboard UI | `frontend/src/pages/tally/*`, `components/tally/*`, `context/TallyAuthContext.jsx`, `config/tallyApi.js` | The admin portal |
| Agent (local executor) | `frontend/electron/tallyAgentCore.cjs`, `preload.cjs`, `main.js` | Reads the branch PC's own Tally, relays to server |

---

## How it connects

- **Same network** as the server → set the branch's Tally address to its PC's LAN IP
  (e.g. `http://192.168.1.50:9000`). No agent needed.
- **Different network** (remote office) → the branch app's agent dials **outbound** to the
  server (WebSocket) and relays. Only way through NAT. This is the default/primary path.

Priority at request time: **live agent → direct address → "not configured".**

---

## Environment variables

**Backend (server):**
```
TALLY_JWT_SECRET=<long random secret>         # admin session signing
TALLY_CONNECTOR_KEY=<shared connector secret>  # agents authenticate with this
TALLY_URL=http://localhost:9000                # default/local Tally (optional)
```

**Web app (Vite build → Vercel):**
```
VITE_API_BASE_URL=https://<your-backend-url>
VITE_TALLY_CONNECTOR_KEY=<same as TALLY_CONNECTOR_KEY>
```

**Electron app (branch PC, optional overrides):**
```
FF_TALLY_SERVER=https://<your-backend-url>     # fallback; web app also passes this
FF_CONNECTOR_KEY=<same connector secret>
FF_APP_URL=http://localhost:5173/login         # dev only: load a local web app
```

---

## Seed the admin credential (one-time)
```
cd backend
node scripts/seed_tally_admin.js            # admin@mail.com / password (bcrypt)
```

## Local development
```
# 1. backend
cd backend && npm run dev

# 2. web app
cd frontend && npm run dev

# 3. simulate a branch agent (no Electron needed)
cd frontend && node electron/run-agent-dev.cjs "Sharjha"
```
Open `/tallydashboard`, log in, select the branch → it connects **via agent**.

## Build the branch desktop app (agent inside)
```
cd frontend && npm run dist         # → frontend/release/*.exe (portable)
```
Distribute the new `.exe` to each branch PC. On branch login the agent auto-binds and
connects. (The app has no auto-updater, so this first rollout is manual per PC.)

---

## Rollout per branch
1. Install the new app `.exe` on the branch PC (Tally already on the same PC).
2. Branch user logs in → agent registers as that branch.
3. Admin opens `/tallydashboard` → selects the branch → **Load Data**.

Branches can be rolled out one at a time; each appears "via agent" once updated.
