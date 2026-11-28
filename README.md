# C.A.S.T.L.E.

Personal financial workstation (Bloomberg-*style* interaction model — **not** Bloomberg-branded).

**Phase:** 1–8 — MVP widgets, expansion modules, desk tools, desktop (Electron), and **risk overlays** (GEO / RISK).

## Layout

```text
apps/web/          Next.js App Router (Phase 3+ terminal shell)
apps/api/          FastAPI + SQLite TTL cache + providers
apps/desktop/      Windows Electron shell — NSIS installer + auto-update
packages/shared/   Shared mnemonics + API types
data/cache/        SQLite DB (gitignored)
docker-compose.yml web + api
.env.example       All provider env vars (empty)
scripts/desktop.*  Windows desktop launchers (+ optional Unix helper for API/web)
.github/workflows/ windows-installer.yml (windows-latest NSIS)
```

## Why Electron (not Tauri)

**Electron** wraps the existing Node/Next UI and spawns the Python FastAPI sidecar with ordinary `child_process` — no Rust toolchain on Al’s Windows box, and secrets stay in process env / gitignored `.env` the same way as Compose. Tauri would be leaner long-term but adds Rust + sidecar packaging overhead for little gain on a personal workstation that already depends on Node + Python.

**Desktop target:** **Windows only** (NSIS `.exe` + portable). No macOS/Linux electron-builder targets or installer/updater path.

## Full-stack merge order

Merge open PRs **bottom-up** onto `main` (each branch stacks on the previous phase):

| Order | PR | Branch | What lands |
| --- | --- | --- | --- |
| 1 | [#1](https://github.com/al902-m/C.A.ST.L.E./pull/1) | `cursor/castle-phase1-2-scaffold-2e21` | Monorepo + FastAPI cache/providers |
| 2 | [#2](https://github.com/al902-m/C.A.ST.L.E./pull/2) | `cursor/castle-phase3-shell-759b` | cmdk + dockview shell |
| 3 | [#4](https://github.com/al902-m/C.A.ST.L.E./pull/4) | `cursor/castle-phase4-widgets-4f5c` | Widget polish + GP bars |
| 4 | [#5](https://github.com/al902-m/C.A.ST.L.E./pull/5) | `cursor/castle-phase5-modules-5d65` | HAZ / WX / AIS / AIR / CRYPTO |
| 5 | [#6](https://github.com/al902-m/C.A.ST.L.E./pull/6) | `cursor/castle-phase6-desk-tools-b84b` | EQS / COMP / PORT desk tools |
| 6 | [#7](https://github.com/al902-m/C.A.ST.L.E./pull/7) | `cursor/castle-phase7-desktop-2ffc` | Electron desktop + sidecars |
| 7 | [#8+](https://github.com/al902-m/C.A.ST.L.E./pulls) | `cursor/castle-phase8-risk-overlays-477c` | RISK / GEO / OVERLAP + §11 gap-fill |
| 8 | *(installer PR)* | `cursor/castle-windows-installer-updates-fbd8` | Windows NSIS + auto-update + GHA |

After each merge, rebase or retarget the next PR onto updated `main` if GitHub reports conflicts. Do **not** merge Phase 8 before Phase 7.

## Desktop app (Windows only)

Feels like one app: Electron window + tray titled **C.A.S.T.L.E.** starts local FastAPI and Next.js as child processes and loads `http://127.0.0.1:3000` (API at `http://127.0.0.1:8000`).

### Prerequisites

- **Windows 10/11 x64**
- **Node.js 20+** and **npm**
- **Python 3.11+** (API sidecar / venv)
- Secrets in `%APPDATA%\C.A.S.T.L.E.\.env` (preferred — survives installers/updates) **or** repo-root `.env` from `.env.example` (**never commit `.env`**)

### How Al installs (end-user `.exe`)

1. Open the latest GitHub **Release** and download **`CASTLE-Setup-*-x64.exe`** (NSIS installer). Portable: `CASTLE-Portable-*-x64.exe`.
2. Run the installer → optional install directory → desktop + Start Menu shortcuts named **C.A.S.T.L.E.**
3. Keep a local clone of this repo (sidecars need it). If the app cannot find the monorepo, set user env `CASTLE_ROOT` to the clone path (or write that path into `%APPDATA%\C.A.S.T.L.E.\castle-root.txt`).
4. Copy secrets once:

```powershell
# Preferred (survives NSIS updates / reinstalls)
New-Item -ItemType Directory -Force "$env:APPDATA\C.A.S.T.L.E." | Out-Null
Copy-Item .env.example "$env:APPDATA\C.A.S.T.L.E.\.env"
notepad "$env:APPDATA\C.A.S.T.L.E.\.env"
```

5. Launch from the desktop shortcut (or Start Menu). Close the window to keep the tray; tray **Quit C.A.S.T.L.E.** stops API + web sidecars.

**Dev daily driver (no installer):**

```powershell
Copy-Item .env.example .env   # or use %APPDATA% path above
npm install
.\scripts\desktop.ps1
# optional production UI: $env:CASTLE_DESKTOP_BUILD='1'; .\scripts\desktop.ps1
```

### How you publish an update (tag → Release assets)

Packaged builds use **electron-updater** against **GitHub Releases** (`latest.yml`). Channels: `latest` (stable) or `beta` (prerelease / `CASTLE_UPDATE_CHANNEL=beta`).

```powershell
# 1. Bump apps/desktop/package.json version (e.g. 0.9.1) and merge to main
# 2. Tag and push — Actions builds on windows-latest and attaches NSIS + latest.yml
git tag v0.9.1
git push origin v0.9.1
```

Or run workflow **Windows installer** (`workflow_dispatch`) for a **draft** Release without a tag.

Installed apps check the feed a few seconds after boot. Update failures are **non-fatal** (current build keeps running). Downloaded updates install **on quit**; `.env`, dock layouts, and PORT notepad live under Electron **userData** and are **not** overwritten (`deleteAppDataOnUninstall: false`).

### Rollback

- Install an older `CASTLE-Setup-*.exe` from a previous Release (same appId → userData kept).
- Or keep the previous installer file and re-run it.
- Uninstall from Windows Apps & features does **not** wipe `%APPDATA%\C.A.S.T.L.E.\` (secrets / layouts stay until you delete that folder yourself).

### Build installers locally (Windows host)

```powershell
npm install
npm run dist:win --workspace=@castle/desktop
# → apps/desktop/dist/CASTLE-Setup-*-x64.exe (+ portable, latest.yml, blockmaps)
```

**Supported CI path:** `.github/workflows/windows-installer.yml` on **`windows-latest`**. Linux Wine/NSIS finalize is unreliable — do not depend on it for Release assets; use the Actions artifacts instead.

### Desktop vs Docker Compose

| Mode | When to use | How |
| --- | --- | --- |
| **Desktop (Electron, Windows)** | Daily personal workstation | NSIS shortcut or `scripts\desktop.cmd` |
| **Docker Compose** | Isolated containers / server-style bring-up | `docker compose up --build` |
| **Dev scripts** | Iterate on API/web without Electron | `bash scripts/dev.sh` |

Desktop and Compose both point the UI at the local API (`NEXT_PUBLIC_API_URL=http://localhost:8000`). Do not weaken secrets handling — never commit `.env`, and use `scripts/check-secrets.sh` (SET/MISSING only).

## Quick start (local, no Docker / no Electron)

```bash
cp .env.example .env   # fill keys when ready; stubs work without them
npm install            # web + desktop workspaces
bash scripts/dev-api.sh &
npm run dev --workspace=@castle/web
# or: bash scripts/dev.sh
```

- API: http://localhost:8000/docs  
- Web: http://localhost:3000  

## Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

- API: http://localhost:8000  
- Web: http://localhost:3000  

## Smoke curls

```bash
bash scripts/smoke.sh http://localhost:8000
```

Acceptance endpoints (plan Appendix B + Phase 5–6):

| Method | Path |
| --- | --- |
| GET | `/health` |
| GET | `/v1/quotes/{ticker}` |
| GET | `/v1/bars/{ticker}?range=1D\|1W\|1M\|1Y\|5Y` |
| GET | `/v1/fundamentals/{ticker}` |
| GET | `/v1/news?ticker=` |
| GET | `/v1/macro/series/{series_id}` |
| GET | `/v1/macro/yield-curve` |
| GET | `/v1/provider-status` |
| GET | `/v1/hazards` |
| GET | `/v1/weather?lat=&lon=` |
| GET | `/v1/ais?bbox=minLat,minLon,maxLat,maxLon` |
| GET | `/v1/air?cargo=true` |
| GET | `/v1/crypto?ids=bitcoin,ethereum` |
| GET | `/v1/screener?sector=&min_market_cap=&max_pe=` |
| GET | `/v1/compare/{ticker}` |
| GET | `/v1/risk?categories=NATURAL,GEOPOLITICAL,MARITIME,WEATHER` |
| WS | `/v1/stream/quotes?tickers=AAPL` |

Missing API keys → honest `meta.mode: "STUB"` / `provider-status` entries; endpoints do not crash.

## API keys

Copy `.env.example` → `.env`, **or** inject via Cloud Agent Secrets / host env and sync:

```bash
bash scripts/check-secrets.sh          # prints SET/MISSING only (never values)
bash scripts/sync-env-from-process.sh  # writes gitignored .env from process env
```

`docker compose` also passes `ALPACA_*` / `FMP_*` / `FINNHUB_*` / `FRED_*` / `SEC_USER_AGENT` from the host process environment (no committed secrets required). Windows Desktop Electron inherits the same rules (loads `%APPDATA%\C.A.S.T.L.E.\.env` or repo `.env` into child processes only; never logs secret values; never packages secrets into NSIS).

Signup links: project **castle-api-keys** sheet.

| Env var | Purpose |
| --- | --- |
| `ALPACA_API_KEY` / `ALPACA_API_SECRET` | Quotes, bars, stream primary |
| `FMP_API_KEY` | Fundamentals + EQS screener + COMP peers (250/day) |
| `FINNHUB_API_KEY` | News + quote fallback |
| `FRED_API_KEY` | Macro series / yield curve |
| `SEC_USER_AGENT` | EDGAR fair-access (name + email; not secret) |
| `TWELVEDATA_API_KEY` | Optional bars fallback |
| `OPENFIGI_API_KEY` | Optional FIGI mapping |
| `AISSTREAM_API_KEY` | Optional AIS primary (else Open Waters keyless) |

**Never commit secrets.** Report SET/MISSING only (`scripts/check-secrets.sh`). Phase 3 requires the six MVP keys SET and `/v1/provider-status` not all stub.

## Shell / CMD

- `/` or `⌘/Ctrl+K` opens the command palette (`cmdk`)
- Mnemonics: `AAPL GP`, `MSFT DES`, `WL`, `MACRO CPIAUCSL`, `NEWS`, `HAZ`, `WX`, `AIS`, `AIR`, `CRYPTO`, `EQS`, `AAPL COMP`, `PORT`, `GEO`, `CONFLICT`, `RISK`, `OVERLAP`
- Multi-pane layout via **dockview** (persisted in `localStorage`)
- Status strip: WS health, cache honesty, provider badges
- Panels call FastAPI only (PORT notepad is browser `localStorage`)

## Providers

| Domain | Primary | Fallback |
| --- | --- | --- |
| Quotes / bars / WS | Alpaca IEX | Finnhub / stub |
| Fundamentals | FMP | SEC EDGAR → stub |
| News | Finnhub | empty/stub |
| Macro | FRED | Bank of Canada Valet (CAD) → stub |
| HAZ | USGS + NASA EONET + GDACS | — (all keyless) |
| WX | Open-Meteo | NWS / ECCC alerts |
| AIS | aisstream (if key SET) | Open Waters (keyless) |
| AIR | OpenSky + cargo callsign filter | airplanes.live / adsb.lol |
| CRYPTO | CoinGecko spot | OKX public SPOT tickers (not Hyperliquid/Bloomberg perps) |
| EQS | Cached FA fields + stub universe (FMP company-screener when free-tier allows; 402 gated) | stub mega-caps |
| COMP | Curated peer map / FMP stock-peers (≤1 call) + cache-only peer FA | industry-cache / stub |
| PORT | localStorage notepad | — (not OMS) |
| GEO / CONFLICT | Finnhub keyword-filtered headlines + place hints | open-source / delayed badge |
| RISK / OVERLAP | Normalized HAZ+WX+AIS+GEO multi-category map | category toggles + stacked overlap badges |

OpenBB is listed as optional in `apps/api/requirements.txt`; Phase 2 ships thin adapters first.

## License / posture

Personal free-tier use. Respect each provider’s ToS and rate limits. No affiliation with Bloomberg L.P.
