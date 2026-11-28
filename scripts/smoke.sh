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

echo "== cache hit recheck /v1/quotes/AAPL =="
curl -sS "${BASE}/v1/quotes/AAPL" | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d.get("meta"))'
