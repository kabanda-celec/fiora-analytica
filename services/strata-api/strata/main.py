from __future__ import annotations

import json
import os
import re
import threading
import uuid
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlparse

import duckdb
import httpx
import sqlglot
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlglot import exp

from strata.simulation import run_monte_carlo

MAX_UPLOAD_BYTES = 50 * 1024 * 1024
MAX_QUERY_ROWS = 1000
DATA_DIR = Path(
    os.environ.get(
        "STRATA_DATA_DIR",
        str(Path(__file__).resolve().parents[1] / "data"),
    )
).expanduser()
DATA_DIR.mkdir(parents=True, exist_ok=True)
DATABASE_PATH = DATA_DIR / "strata.duckdb"
DB = duckdb.connect(str(DATABASE_PATH))
DB_LOCK = threading.RLock()
DB.execute(
    """
    CREATE TABLE IF NOT EXISTS _strata_sources (
        source_id VARCHAR PRIMARY KEY,
        filename VARCHAR NOT NULL,
        table_name VARCHAR NOT NULL UNIQUE,
        stored_path VARCHAR NOT NULL,
        row_count BIGINT NOT NULL,
        schema_json VARCHAR NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT current_timestamp
    )
    """
)

app = FastAPI(
    title="Fiora Strata API",
    description="Local-first analytics workbench API.",
    version="0.1.0",
)

READ_FUNCTIONS = {
    "read_csv",
    "read_csv_auto",
    "read_json",
    "read_json_auto",
    "read_parquet",
    "read_text",
    "read_blob",
    "glob",
    "query",
    "query_table",
}


class QueryRequest(BaseModel):
    sql: str = Field(min_length=1, max_length=20_000)
    limit: int = Field(default=MAX_QUERY_ROWS, ge=1, le=MAX_QUERY_ROWS)


class SimulationRequest(BaseModel):
    distribution: str = Field(default="normal", pattern="^(normal|uniform|triangular)$")
    iterations: int = Field(default=10_000, ge=100, le=100_000)
    seed: int | None = None
    mean: float = 100
    stddev: float = Field(default=15, gt=0)
    lower: float = 0
    upper: float = 200
    mode: float = 100


class AgentRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=8_000)
    base_url: str = Field(min_length=1, max_length=2_000)
    api_key: str = Field(min_length=1, max_length=4_000)
    model: str = Field(min_length=1, max_length=256)


def _quote_identifier(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


def _sources() -> list[dict[str, object]]:
    rows = DB.execute(
        """
        SELECT source_id, filename, table_name, row_count, schema_json, created_at
        FROM _strata_sources
        ORDER BY created_at, filename
        """
    ).fetchall()
    return [
        {
            "id": row[0],
            "filename": row[1],
            "table_name": row[2],
            "row_count": row[3],
            "columns": json.loads(row[4]),
            "created_at": row[5].isoformat(),
        }
        for row in rows
    ]


def _knowledge_graph(sources: list[dict[str, object]]) -> dict[str, object]:
    nodes: list[dict[str, object]] = []
    edges: list[dict[str, object]] = []
    id_columns: list[tuple[str, str, str]] = []

    for source in sources:
        table_name = str(source["table_name"])
        nodes.append(
            {
                "id": str(source["id"]),
                "label": str(source["filename"]),
                "kind": "dataset",
                "row_count": source["row_count"],
            }
        )
        for column in source["columns"]:
            column_name = str(column["name"])
            column_id = f'{source["id"]}:{column_name}'
            nodes.append(
                {
                    "id": column_id,
                    "label": column_name,
                    "kind": "column",
                    "data_type": column["type"],
                    "table_name": table_name,
                }
            )
            edges.append(
                {
                    "source": str(source["id"]),
                    "target": column_id,
                    "kind": "has_column",
                    "confidence": "certain",
                }
            )
            if column_name.casefold().endswith("_id"):
                id_columns.append(
                    (str(source["id"]), column_name, str(column["type"]).casefold())
                )

    primary_candidates = [
        (str(source["id"]), str(source["table_name"]), column)
        for source in sources
        for column in source["columns"]
        if str(column["name"]).casefold() == "id"
    ]
    for source_id, foreign_name, foreign_type in id_columns:
        for target_id, _table_name, target_column in primary_candidates:
            if source_id != target_id and foreign_type == str(target_column["type"]).casefold():
                foreign_node = f"{source_id}:{foreign_name}"
                target_node = f"{target_id}:{target_column['name']}"
                edges.append(
                    {
                        "source": foreign_node,
                        "target": target_node,
                        "kind": "possible_foreign_key",
                        "confidence": "heuristic",
                    }
                )

    return {"nodes": nodes, "edges": edges}


def _safe_query_ast(sql: str, registered_tables: set[str]) -> exp.Expression:
    try:
        parsed = sqlglot.parse(sql, read="duckdb")
    except sqlglot.errors.ParseError as error:
        raise HTTPException(status_code=400, detail=f"Invalid SQL: {error}") from error
    if len(parsed) != 1 or parsed[0] is None:
        raise HTTPException(status_code=400, detail="Provide exactly one SQL statement.")

    statement = parsed[0]
    if not isinstance(statement, (exp.Select, exp.Union, exp.Intersect, exp.Except)):
        raise HTTPException(status_code=400, detail="Only SELECT queries are allowed.")

    cte_names = {
        cte.alias_or_name.casefold()
        for cte in statement.find_all(exp.CTE)
    }
    allowed_tables = {name.casefold() for name in registered_tables}
    for table in statement.find_all(exp.Table):
        if table.catalog or table.db:
            raise HTTPException(status_code=400, detail="Qualified table names are not allowed.")
        name = table.name.casefold()
        if name not in cte_names and name not in allowed_tables:
            raise HTTPException(
                status_code=400,
                detail=f"Query references an unregistered table: {table.name}",
            )

    for function in statement.find_all(exp.Func):
        if function.sql_name().casefold() in READ_FUNCTIONS:
            raise HTTPException(
                status_code=400,
                detail="External file and dynamic query functions are not allowed.",
            )
    return statement


def _json_value(value: object) -> object:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, bytes):
        return value.hex()
    return value


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "fiora-strata"}


@app.get("/api/sources")
def list_sources() -> list[dict[str, object]]:
    with DB_LOCK:
        return _sources()


@app.post("/api/sources")
async def add_source(file: UploadFile = File(...)) -> dict[str, object]:
    original_name = Path(file.filename or "upload").name
    extension = Path(original_name).suffix.casefold()
    readers = {
        ".csv": "read_csv_auto",
        ".json": "read_json_auto",
        ".jsonl": "read_json_auto",
        ".parquet": "read_parquet",
    }
    if extension not in readers:
        raise HTTPException(
            status_code=415,
            detail="Supported formats are CSV, JSON, JSONL, and Parquet.",
        )

    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds the 50 MiB upload limit.")
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")

    source_id = uuid.uuid4().hex
    table_name = f"src_{source_id}"
    stored_path = DATA_DIR / f"{source_id}{extension}"
    stored_path.write_bytes(content)

    try:
        with DB_LOCK:
            DB.execute(
                f"CREATE TABLE {_quote_identifier(table_name)} "
                f"AS SELECT * FROM {readers[extension]}(?)",
                [str(stored_path)],
            )
            columns = [
                {"name": row[0], "type": row[1]}
                for row in DB.execute(
                    f"DESCRIBE SELECT * FROM {_quote_identifier(table_name)}"
                ).fetchall()
            ]
            row_count = int(
                DB.execute(
                    f"SELECT count(*) FROM {_quote_identifier(table_name)}"
                ).fetchone()[0]
            )
            DB.execute(
                """
                INSERT INTO _strata_sources
                    (source_id, filename, table_name, stored_path, row_count, schema_json)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                [
                    source_id,
                    original_name,
                    table_name,
                    str(stored_path),
                    row_count,
                    json.dumps(columns),
                ],
            )
            source = next(item for item in _sources() if item["id"] == source_id)
    except duckdb.Error as error:
        with DB_LOCK:
            DB.execute(f"DROP TABLE IF EXISTS {_quote_identifier(table_name)}")
        stored_path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=f"Could not read uploaded data: {error}") from error
    except Exception:
        stored_path.unlink(missing_ok=True)
        raise

    return source


@app.get("/api/knowledge-graph")
def knowledge_graph() -> dict[str, object]:
    with DB_LOCK:
        return _knowledge_graph(_sources())


@app.post("/api/query")
def query_data(request: QueryRequest) -> dict[str, object]:
    with DB_LOCK:
        sources = _sources()
        registered_tables = {str(source["table_name"]) for source in sources}
        _safe_query_ast(request.sql, registered_tables)
        try:
            cursor = DB.execute(
                f"SELECT * FROM ({request.sql.rstrip().removesuffix(';')}) "
                f"AS _strata_result LIMIT {request.limit}"
            )
        except duckdb.Error as error:
            raise HTTPException(status_code=400, detail=f"Query failed: {error}") from error
        columns = [item[0] for item in cursor.description or []]
        rows = [
            {name: _json_value(value) for name, value in zip(columns, row)}
            for row in cursor.fetchmany(request.limit)
        ]
        return {"columns": columns, "rows": rows, "row_count": len(rows)}


@app.post("/api/simulations/monte-carlo")
def simulate(request: SimulationRequest) -> dict[str, object]:
    try:
        return run_monte_carlo(**request.model_dump())
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.post("/api/agent/chat")
async def agent_chat(request: AgentRequest) -> dict[str, str]:
    parsed_url = urlparse(request.base_url)
    if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
        raise HTTPException(status_code=422, detail="base_url must be an HTTP(S) URL.")

    base_url = request.base_url.rstrip("/")
    if base_url.endswith("/chat/completions"):
        endpoint = base_url
    elif base_url.endswith("/v1"):
        endpoint = f"{base_url}/chat/completions"
    else:
        endpoint = f"{base_url}/v1/chat/completions"

    with DB_LOCK:
        context = _knowledge_graph(_sources())
    system_context = (
        "You are Fiora Strata's analytics assistant. Use only the supplied catalog "
        "metadata and graph as verified project context. Do not claim to have queried "
        "rows or executed simulations. Treat inferred relationships as hypotheses. "
        "The user must run SQL or a simulation to obtain data results. "
        f"Current metadata context (no source rows or credentials): {json.dumps(context)}"
    )
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            response = await client.post(
                endpoint,
                headers={"Authorization": f"Bearer {request.api_key}"},
                json={
                    "model": request.model,
                    "messages": [
                        {"role": "system", "content": system_context},
                        {"role": "user", "content": request.prompt},
                    ],
                },
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Model provider returned HTTP {error.response.status_code}.",
        ) from error
    except httpx.RequestError as error:
        raise HTTPException(status_code=502, detail="Could not reach the model provider.") from error

    try:
        answer = response.json()["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise HTTPException(
            status_code=502,
            detail="Model provider response did not match the OpenAI-compatible chat format.",
        ) from error
    if not isinstance(answer, str):
        raise HTTPException(
            status_code=502,
            detail="Model provider returned a non-text response.",
        )
    return {"answer": answer, "model": request.model}
