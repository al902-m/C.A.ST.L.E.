#!/usr/bin/env bash
set -euo pipefail
BASE="${1:-http://localhost:8000}"

echo "== GET /health =="
curl -sS "${BASE}/health" | python3 -m json.tool

echo "== GET /v1/quotes/AAPL =="
curl -sS "${BASE}/v1/quotes/AAPL" | python3 -m json.tool

echo "== GET /v1/bars/AAPL?range=1M =="
curl -sS "${BASE}/v1/bars/AAPL?range=1M" | python3 -m json.tool | head -n 40

echo "== GET /v1/fundamentals/AAPL =="
curl -sS "${BASE}/v1/fundamentals/AAPL" | python3 -m json.tool

echo "== GET /v1/news?ticker=AAPL =="
curl -sS "${BASE}/v1/news?ticker=AAPL" | python3 -m json.tool

echo "== GET /v1/macro/series/CPIAUCSL =="
curl -sS "${BASE}/v1/macro/series/CPIAUCSL" | python3 -m json.tool | head -n 40

echo "== GET /v1/macro/yield-curve =="
curl -sS "${BASE}/v1/macro/yield-curve" | python3 -m json.tool

echo "== GET /v1/provider-status =="
curl -sS "${BASE}/v1/provider-status" | python3 -m json.tool

echo "== GET /v1/hazards =="
curl -sS "${BASE}/v1/hazards" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"events":len(d.get("events")or[]),"meta":d.get("meta")})'

echo "== GET /v1/weather =="
curl -sS "${BASE}/v1/weather" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"temp":(d.get("current")or{}).get("temperature_c"),"meta":d.get("meta")})'

echo "== GET /v1/ais =="
curl -sS "${BASE}/v1/ais" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"vessels":len(d.get("vessels")or[]),"meta":d.get("meta")})'

echo "== GET /v1/air =="
curl -sS "${BASE}/v1/air" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"aircraft":len(d.get("aircraft")or[]),"meta":d.get("meta")})'

echo "== GET /v1/crypto =="
curl -sS "${BASE}/v1/crypto" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"quotes":len(d.get("quotes")or[]),"meta":d.get("meta")})'

echo "== GET /v1/screener =="
curl -sS "${BASE}/v1/screener?sector=Technology&limit=10" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"rows":len(d.get("rows")or[]),"meta":d.get("meta"),"budget":d.get("fmp_budget_remaining")})'

echo "== GET /v1/compare/AAPL =="
curl -sS "${BASE}/v1/compare/AAPL" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"ticker":d.get("ticker"),"peers":d.get("peers"),"rows":len(d.get("rows")or[]),"meta":d.get("meta")})'

echo "== GET /v1/risk =="
curl -sS "${BASE}/v1/risk" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"events":len(d.get("events")or[]),"overlaps":len(d.get("overlaps")or[]),"categories":d.get("categories"),"meta":d.get("meta")})'

echo "== GET /v1/risk?categories=GEOPOLITICAL =="
curl -sS "${BASE}/v1/risk?categories=GEOPOLITICAL" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"events":len(d.get("events")or[]),"meta":d.get("meta")})'

echo "== GET /v1/net =="
curl -sS "${BASE}/v1/net" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"configured":d.get("configured"),"events":len(d.get("events")or[]),"countries":len(d.get("countries")or[]),"meta":d.get("meta")})'

echo "== GET /v1/social?ticker=AAPL =="
curl -sS "${BASE}/v1/social?ticker=AAPL" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"items":len(d.get("items")or[]),"vectors":[(v.get("id"),v.get("mode"),v.get("available")) for v in (d.get("vectors")or[])],"meta":d.get("meta")})'

echo "== GET /v1/aware?ticker=AAPL =="
curl -sS "${BASE}/v1/aware?ticker=AAPL" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"score":d.get("score"),"heat":d.get("heat"),"meta":d.get("meta")})'

echo "== GET /v1/threat?context=equity&ticker=AAPL =="
curl -sS "${BASE}/v1/threat?context=equity&ticker=AAPL" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"metric":d.get("metric_kind"),"pct":d.get("metric_pct"),"conf":d.get("confidence_pct"),"meta":d.get("meta")})'

echo "== GET /v1/threat?context=natural =="
curl -sS "${BASE}/v1/threat?context=natural" | python3 -c 'import sys,json; d=json.load(sys.stdin); print({"metric":d.get("metric_kind"),"pct":d.get("metric_pct"),"conf":d.get("confidence_pct"),"meta":d.get("meta")})'

echo "== cache hit recheck /v1/quotes/AAPL =="
curl -sS "${BASE}/v1/quotes/AAPL" | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d.get("meta"))'
