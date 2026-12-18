# Fiora Strata

Fiora Strata is an incubating, local-first analytics workbench—not a production IDE or a ratified part of the Fiora Analytica specification.

## Current prototype

- Import local CSV, JSON, JSONL, and Parquet files into a local DuckDB database.
- Inspect source schemas in a dynamically refreshed metadata catalog.
- Explore heuristic join candidates between matching `*_id` and `id` columns.
- Run read-only DuckDB SQL against registered datasets, with a 1,000-row result cap.
- Preview query results and a simple numeric bar chart.
- Run seedable normal, uniform, and triangular Monte Carlo simulations.
- Optionally send catalog metadata and a prompt to an OpenAI-compatible chat-completions endpoint.

The relationship graph is a suggestion, not verified lineage. The simulator currently samples one configured variable; it does not run arbitrary simulation code. The AI integration is an adapter seam, not support for every vendor protocol. Any provider with a compatible chat-completions API can be configured by base URL, model ID, and key; other protocols need a dedicated adapter.

## Run locally

Requires Python 3.11+ and Node.js 20+.

In one terminal:

```bash
cd services/strata-api
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn strata.main:app --reload
```

In another terminal:

```bash
cd apps/strata-ui
npm install
npm run dev
```

Open the local URL printed by Vite. The API listens on `127.0.0.1:8000`; the UI proxies `/api` requests to it. DuckDB and uploaded source files are stored under `services/strata-api/data/` by default. Set `STRATA_DATA_DIR` to use another local directory.

## Model credentials and data handling

The model API key is held in the UI session state and sent to the local API for that request only. It is not written to the project database or a settings file. The API sends the prompt and catalog metadata to the configured endpoint; uploaded rows are not included. Do not configure a provider you do not trust, and do not send sensitive prompts.

This prototype binds to localhost by default and has not been hardened for network exposure or multi-user deployment. Do not expose it to an untrusted network. Do not import sensitive data unless you have reviewed the local data-handling implications.

## Development checks

```bash
cd services/strata-api
python -m unittest discover -s tests
```

```bash
cd apps/strata-ui
npm run build
```

## Planned boundaries

Database connectors, collaborative workspaces, dashboards with saved state, broader simulation models, persistent model-provider profiles, and vendor-specific AI adapters are not implemented yet. They should be designed with explicit permission, provenance, privacy, and compatibility boundaries before being added.
