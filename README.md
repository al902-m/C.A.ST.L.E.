# C.A.S.T.L.E.

Personal financial workstation (Bloomberg-*style* interaction model — **not** Bloomberg-branded).

**Phase:** 1–6 — MVP widgets (WL / GP / FA·DES / MACRO / NEWS), expansion modules (HAZ / WX / AIS / AIR / CRYPTO), and desk tools (EQS / COMP / PORT).

## Layout

```text
apps/web/          Next.js App Router (Phase 3+ terminal shell)
apps/api/          FastAPI + SQLite TTL cache + providers
packages/shared/   Shared mnemonics + API types
data/cache/        SQLite DB (gitignored)
docker-compose.yml web + api
.env.example       All provider env vars (empty)
```

## Full-stack merge order

Merge open PRs **bottom-up** onto `main` (each branch stacks on the previous phase):

| Order | PR | Branch | What lands |
| --- | --- | --- | --- |
| 1 | [#1](https://github.com/al902-m/C.A.ST.L.E./pull/1) | `cursor/castle-phase1-2-scaffold-2e21` | Monorepo + FastAPI cache/providers |
| 2 | [#2](https://github.com/al902-m/C.A.ST.L.E./pull/2) | `cursor/castle-phase3-shell-759b` | cmdk + dockview shell |
| 3 | [#4](https://github.com/al902-m/C.A.ST.L.E./pull/4) | `cursor/castle-phase4-widgets-4f5c` | Widget polish + GP bars |
| 4 | [#5](https://github.com/al902-m/C.A.ST.L.E./pull/5) | `cursor/castle-phase5-modules-5d65` | HAZ / WX / AIS / AIR / CRYPTO |
| 5 | *(this PR)* | `cursor/castle-phase6-desk-tools-b84b` | EQS / COMP / PORT desk tools |

After each merge, rebase or retarget the next PR onto updated `main` if GitHub reports conflicts. Do **not** merge Phase 6 before Phase 5.

## Quick start (local, no Docker)

```bash
cp .env.example .env   # fill keys when ready; stubs work without them
npm install            # web workspace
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
| WS | `/v1/stream/quotes?tickers=AAPL` |

Missing API keys → honest `meta.mode: "STUB"` / `provider-status` entries; endpoints do not crash.

## API keys

Copy `.env.example` → `.env`, **or** inject via Cloud Agent Secrets / host env and sync:

```bash
bash scripts/check-secrets.sh          # prints SET/MISSING only (never values)
bash scripts/sync-env-from-process.sh  # writes gitignored .env from process env
```

`docker compose` also passes `ALPACA_*` / `FMP_*` / `FINNHUB_*` / `FRED_*` / `SEC_USER_AGENT` from the host process environment (no committed secrets required).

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
- Mnemonics: `AAPL GP`, `MSFT DES`, `WL`, `MACRO CPIAUCSL`, `NEWS`, `HAZ`, `WX`, `AIS`, `AIR`, `CRYPTO`, `EQS`, `AAPL COMP`, `PORT`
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
| CRYPTO | CoinGecko spot | — (not Hyperliquid/Bloomberg) |
| EQS | Cached FA fields + stub universe (FMP company-screener when free-tier allows; 402 gated) | stub mega-caps |
| COMP | Curated peer map / FMP stock-peers (≤1 call) + cache-only peer FA | industry-cache / stub |
| PORT | localStorage notepad | — (not OMS) |

OpenBB is listed as optional in `apps/api/requirements.txt`; Phase 2 ships thin adapters first.

## License / posture

Personal free-tier use. Respect each provider’s ToS and rate limits. No affiliation with Bloomberg L.P.
