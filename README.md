# C.A.S.T.L.E.

Personal financial workstation (institutional terminal-style interaction model — independent product branding).

**Phase:** 1–12 — MVP widgets, expansion modules, desk tools, desktop (Electron), risk overlays (GEO / RISK), sparse UI cues + welcome voice, social awareness + threat assessment (free/open sources), Windows pack harden, first-run disclaimer + graphics profiles.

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
| 7 | [#9](https://github.com/al902-m/C.A.ST.L.E./pull/9) | `cursor/castle-phase8-risk-overlays-477c` | RISK / GEO / OVERLAP + §11 gap-fill |
| 8 | [#10](https://github.com/al902-m/C.A.ST.L.E./pull/10) | `cursor/castle-windows-installer-updates-fbd8` | Windows NSIS + auto-update + GHA |
| 9 | [#12](https://github.com/al902-m/C.A.ST.L.E./pull/12) | `cursor/castle-phase10-audio-dc5d` | Welcome voice + UI cues (stacks on #10) |
| 10 | [#13](https://github.com/al902-m/C.A.ST.L.E./pull/13) | `cursor/castle-phase11-social-threat-e4cd` | SOC / AWARE / THREAT + desktop pack harden (stacks on #12) |
| 11 | [#14](https://github.com/al902-m/C.A.ST.L.E./pull/14) | `cursor/castle-phase11-bug-perf-b333` | Phase 11 bug + perf pass (stacks on #13) |
| 12 | [#15](https://github.com/al902-m/C.A.ST.L.E./pull/15) | `cursor/castle-phase12-hw-disclaimer-f8a1` | First-run disclaimer + graphics profiles (stacks on #14) |

After each merge, rebase or retarget the next PR onto updated `main` if GitHub reports conflicts. Do **not** merge Phase 8 before Phase 7. Merge **#10 → #12 → #13 → #14 → #15** in that order after #9.

## Desktop app (Windows only)

End-user path is **Windows only**: **Download → Install → Launch**. One Electron app titled **C.A.S.T.L.E.** — the NSIS installer **bundles** the FastAPI API (embeddable Python) and a static UI. **No Node.js, no Python, and no git clone** for end users. No macOS/Linux installer or auto-update path.

### Install (3 steps)

1. **Download** `CASTLE-Setup-*-x64.exe` from the latest [GitHub Release](https://github.com/al902-m/C.A.ST.L.E./releases).
2. **Install** — run the installer → Next / Next / Finish (desktop + Start Menu shortcuts). If C.A.S.T.L.E. is already installed, Setup offers **Update** (keep AppData keys/prefs), **Remove** (uninstall + delete AppData), or **Remove + Reinstall** (replace program files; keep AppData). Silent / auto-update installs skip the prompt and always preserve userData.
3. **Launch** — double-click **C.A.S.T.L.E.** On first run, **Accept** the institutional disclaimer (not investment advice · open/delayed data · no brokerage), then enter API keys (or continue without keys for delayed / stub data). Disclaimer + keys are saved only under `%APPDATA%\C.A.S.T.L.E.\` (never inside the `.exe`, never committed).

That’s it. Close the window to keep the tray; tray **Quit C.A.S.T.L.E.** stops local API + UI.

**Audio (Phase 10 / #12):** cold start plays a short “Welcome to Castle.” (once). Bottom-bar **AUDIO** controls master mute, welcome, alerts, volume, and optional WL ticks. Prefs live in `%APPDATA%\C.A.S.T.L.E.\audio-prefs.json` and survive NSIS updates (same as `.env`).

**Social / threat (Phase 11 / #13):** `SOC` `AWARE` `THREAT`/`ASM` — public headline proxies + awareness heat + context pressure/disruption heuristics. Free/open sources only (Finnhub + public RSS + existing HAZ/AIS/RISK). No X API / no paid social. Cache-first, debounced, virtualized lists.

**Disclaimer + graphics (Phase 12):** Blocking first-install disclaimer (`disclaimer.json`) served over `castle://` (not `file://` — required with `GrantFileProtocolExtraPrivileges` off). Bottom-bar **GFX** picker — Auto (hardware default) or Efficiency / Balanced / Performance / Max. Max densifies maps + smoother AIR refresh on beefy NVIDIA+CPU; Efficiency limits concurrent provider fetches (Intel-friendly). Prefs: `perf-prefs.json` (+ cached `hardware-profile.json`). Shell windows are resizable/maximizable with sticky Accept on short viewports.

**Pack harden (release / #10+#13):** `asar` + `compression: maximum` + Electron fuses (`afterPack`); DevTools off when packaged (override `CASTLE_DEVTOOLS=1`); F12 / Ctrl+Shift+I|J|C|U blocked; Inspect context menu suppressed; no browser source maps; strip maps/TS from pack; terser minify main-process JS on `dist:win`. Raises the bar against easy source exposure — **not** military-grade.

### Publish an update

```powershell
# Bump apps/desktop/package.json version, merge, then:
git tag v0.10.0
git push origin v0.10.0
```

GitHub Actions (`windows-latest`) packs sidecars, builds NSIS/portable, and attaches `CASTLE-Setup-*.exe` + `latest.yml` to the Release. Packaged apps auto-check that feed (`electron-updater`; channel `latest` or `CASTLE_UPDATE_CHANNEL=beta`). Update failures are non-fatal; installs apply on quit. UserData (`.env`, dock layouts, PORT, `audio-prefs.json`, `disclaimer.json`, `perf-prefs.json`) is preserved (`deleteAppDataOnUninstall: false`). Update-ready plays a soft double-ding.

Or: Actions → **Windows installer** → Run workflow → draft Release.

### Rollback

Re-run an older `CASTLE-Setup-*.exe` from a previous Release. Choose **Update** (or **Remove + Reinstall**) to keep `%APPDATA%\C.A.S.T.L.E.\`. Standalone uninstall and Setup **Remove** ask before deleting AppData (default: keep).

### Dev / contributors (optional)

```powershell
Copy-Item .env.example .env
npm install
.\scripts\desktop.ps1
```

Local Windows pack (mirrors CI):

```powershell
powershell -File .\scripts\pack-win-resources.ps1
npm run dist:win --workspace=@castle/desktop
```

Linux cannot finalize NSIS (Wine `c0000135`); use GHA artifacts.

### Desktop vs Docker Compose

| Mode | When to use | How |
| --- | --- | --- |
| **Desktop (Windows `.exe`)** | Daily personal workstation | Download → Install → Launch |
| **Docker Compose** | Isolated containers / server-style bring-up | `docker compose up --build` |
| **Dev scripts** | Iterate on API/web without the installer | `bash scripts/dev.sh` / `scripts\desktop.ps1` |

**Bind risk:** Desktop always binds the API/UI to `127.0.0.1` (loopback). Docker Compose defaults to `API_HOST=0.0.0.0` so containers can talk on the compose network — treat that as **lab-only**; do not expose port 8000 to an untrusted LAN. Packaged desktop also sets `CASTLE_ENFORCE_LOOPBACK=1` (non-loopback peers get 403).

Never commit `.env`. Use `scripts/check-secrets.sh` (SET/MISSING only). CI: `.github/workflows/security.yml` (gitleaks, advisory npm/pip audit, Bandit, CodeQL, CycloneDX SBOM).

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
| GET | `/v1/social?ticker=` |
| GET | `/v1/aware?ticker=` |
| GET | `/v1/threat?context=equity&ticker=` |
| WS | `/v1/stream/quotes?tickers=AAPL` |

Missing API keys → honest `meta.mode: "STUB"` / `provider-status` entries; endpoints do not crash.

## API keys

Copy `.env.example` → `.env`, **or** inject via Cloud Agent Secrets / host env and sync:

```bash
bash scripts/check-secrets.sh          # prints SET/MISSING only (never values)
bash scripts/sync-env-from-process.sh  # writes gitignored .env from process env
```

`docker compose` also passes `ALPACA_*` / `FMP_*` / `FINNHUB_*` / `FRED_*` / `SEC_USER_AGENT` from the host process environment (no committed secrets required). The Windows installer first-run wizard writes keys only to `%APPDATA%\C.A.S.T.L.E.\.env` (never logs values; never packages secrets into NSIS).

Signup links: project **castle-api-keys** sheet.

| Env var | Purpose |
| --- | --- |
| `ALPACA_API_KEY` / `ALPACA_API_SECRET` | Quotes, bars, stream primary |
| `FMP_API_KEY` | Fundamentals + EQS screener + COMP peers (250/day) |
| `FINNHUB_API_KEY` | News + quote fallback + SOC headline vector |
| `FRED_API_KEY` | Macro series / yield curve |
| `SEC_USER_AGENT` | EDGAR fair-access (name + email; not secret) |
| `TWELVEDATA_API_KEY` | Optional bars fallback |
| `OPENFIGI_API_KEY` | Optional FIGI mapping |
| `AISSTREAM_API_KEY` | Optional AIS primary (else Open Waters keyless) |
| `NASA_FIRMS_MAP_KEY` | Optional HAZ active fires (NASA FIRMS free MAP_KEY) |
| `CLOUDFLARE_API_TOKEN` | Optional **NET / OUTAGE / RADAR** (+ GEO/RISK) — Radar Read; Cloud Agent Secret name `cloudflare` also accepted |
| `ACLED_EMAIL` / `ACLED_PASSWORD` | Optional GEO/CONFLICT structured events (myACLED) |
| `UCDP_ACCESS_TOKEN` | Optional GEO/CONFLICT research-grade GED |

**Never commit secrets.** Report SET/MISSING only (`scripts/check-secrets.sh`). Phase 3 requires the six MVP keys SET and `/v1/provider-status` not all stub.

## Shell / CMD

- `/` or `⌘/Ctrl+K` opens the command palette (`cmdk`)
- Mnemonics: `AAPL GP`, `MSFT DES`, `WL`, `MACRO CPIAUCSL`, `NEWS`, `HAZ`, `WX`, `AIS`, `AIR`, `CRYPTO`, `EQS`, `AAPL COMP`, `PORT`, `GEO`, `CONFLICT`, `RISK`, `OVERLAP`, `NET`, `OUTAGE`, `RADAR`, `AAPL SOC`, `AWARE`, `THREAT`, `ASM`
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
| HAZ | USGS + NASA EONET + GDACS (+ FIRMS when MAP_KEY SET) | FIRMS optional |
| WX | Open-Meteo | NWS / ECCC alerts |
| AIS | aisstream (if key SET) | Open Waters (keyless) |
| AIR | OpenSky + cargo callsign filter | airplanes.live / adsb.lol |
| CRYPTO | CoinGecko spot | OKX public SPOT tickers (not Hyperliquid / proprietary perps) |
| EQS | Cached FA fields + stub universe (FMP company-screener when free-tier allows; 402 gated) | stub mega-caps |
| COMP | Curated peer map / FMP stock-peers (≤1 call) + cache-only peer FA | industry-cache / stub |
| PORT | localStorage notepad | — (not OMS) |
| GEO / CONFLICT | GDELT DOC (keyless) + Finnhub keywords (+ ACLED / UCDP / Radar when keys SET) | open-source / delayed badge |
| NET / OUTAGE / RADAR | Cloudflare Radar outages + country rollup map | graceful if token missing |
| RISK / OVERLAP | Normalized HAZ+WX+AIS+GEO multi-source map | category toggles + stacked overlap badges |
| SOC | Finnhub company news + public RSS proxies | UNAVAILABLE for X / Reddit (no paid social) |
| AWARE | News/RSS burst + RISK + HAZ + AIS heat | cache-first score 0–100 |
| THREAT / ASM | Weighted open-data pressure / disruption heuristics | methodology drawer + disclaimer |

OpenBB is listed as optional in `apps/api/requirements.txt`; Phase 2 ships thin adapters first.

## License / posture

Personal free-tier use. Respect each provider’s ToS and rate limits. Independent research desk — no affiliation with commercial market-data terminal vendors.
