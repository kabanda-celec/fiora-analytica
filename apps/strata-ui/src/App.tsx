import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

type Column = { name: string; type: string };
type Source = {
  id: string;
  filename: string;
  table_name: string;
  row_count: number;
  columns: Column[];
};
type GraphNode = {
  id: string;
  label: string;
  kind: "dataset" | "column";
  data_type?: string;
  table_name?: string;
  row_count?: number;
};
type GraphEdge = {
  source: string;
  target: string;
  kind: string;
  confidence: string;
};
type QueryResult = {
  columns: string[];
  rows: Record<string, unknown>[];
  row_count: number;
};
type Simulation = {
  distribution: string;
  iterations: number;
  mean: number;
  p5: number;
  p50: number;
  p95: number;
  min: number;
  max: number;
  histogram: { start: number; end: number; count: number }[];
};

type WorkspaceTab = "query" | "graph" | "simulation" | "agent";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.detail ?? `Request failed (${response.status})`);
  }
  return body as T;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

function App() {
  const [tab, setTab] = useState<WorkspaceTab>("query");
  const [sources, setSources] = useState<Source[]>([]);
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] }>({
    nodes: [],
    edges: [],
  });
  const [file, setFile] = useState<File | null>(null);
  const [sql, setSql] = useState("SELECT 1 AS getting_started");
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [distribution, setDistribution] = useState("normal");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [providerUrl, setProviderUrl] = useState("https://api.openai.com");
  const [providerModel, setProviderModel] = useState("");
  const [providerKey, setProviderKey] = useState("");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");

  const refreshCatalog = useCallback(async () => {
    const [nextSources, nextGraph] = await Promise.all([
      request<Source[]>("/api/sources"),
      request<{ nodes: GraphNode[]; edges: GraphEdge[] }>("/api/knowledge-graph"),
    ]);
    setSources(nextSources);
    setGraph(nextGraph);
    return nextSources;
  }, []);

  useEffect(() => {
    refreshCatalog().catch((error: unknown) => {
      setStatus(error instanceof Error ? error.message : "Could not connect to the Strata API.");
    });
  }, [refreshCatalog]);

  const numericColumn = useMemo(
    () =>
      queryResult?.columns.find((column) =>
        queryResult.rows.some((row) => typeof row[column] === "number"),
      ),
    [queryResult],
  );

  async function uploadSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    const form = event.currentTarget;
    setBusy(true);
    setStatus("");
    try {
      const body = new FormData();
      body.append("file", file);
      const source = await request<Source>("/api/sources", { method: "POST", body });
      const nextSources = await refreshCatalog();
      setSql(`SELECT * FROM ${source.table_name} LIMIT 100`);
      setFile(null);
      form.reset();
      setStatus(`Indexed ${source.filename} · ${formatNumber(source.row_count)} rows`);
      if (nextSources.length === 1) setTab("query");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runQuery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      const result = await request<QueryResult>("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql }),
      });
      setQueryResult(result);
      setStatus(`${formatNumber(result.row_count)} rows returned`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Query failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runSimulation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setStatus("");
    try {
      const result = await request<Simulation>("/api/simulations/monte-carlo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          distribution,
          iterations: Number(form.get("iterations")),
          seed: form.get("seed") ? Number(form.get("seed")) : null,
          mean: Number(form.get("mean")),
          stddev: Number(form.get("stddev")),
          lower: Number(form.get("lower")),
          upper: Number(form.get("upper")),
          mode: Number(form.get("mode")),
        }),
      });
      setSimulation(result);
      setStatus("Simulation complete");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Simulation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function askAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    setAnswer("");
    try {
      const result = await request<{ answer: string }>("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          base_url: providerUrl,
          model: providerModel,
          api_key: providerKey,
        }),
      });
      setAnswer(result.answer);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The agent request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">F</div>
          <div>
            <strong>Fiora Strata</strong>
            <span>ANALYTICS WORKSPACE</span>
          </div>
        </div>
        <div className="topbar-center">
          <span className="online-dot" />
          Local workspace
          <span className="divider">/</span>
          {sources.length} source{sources.length === 1 ? "" : "s"}
        </div>
        <div className="topbar-right">
          <span className="version-pill">INCUBATING · 0.1</span>
          <div className="avatar">FS</div>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-heading">
            <span>PROJECT EXPLORER</span>
            <span className="icon-muted">···</span>
          </div>
          <form className="upload-card" onSubmit={uploadSource}>
            <label htmlFor="source-file">Data sources</label>
            <span className="muted small">Add CSV, JSON, JSONL or Parquet</span>
            <input
              id="source-file"
              type="file"
              accept=".csv,.json,.jsonl,.parquet"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <button className="button button-outline upload-button" disabled={!file || busy}>
              {busy && file ? "Importing…" : "＋ Import data"}
            </button>
          </form>

          <div className="source-list">
            <div className="section-label">
              <span>TABLES</span>
              <span>{sources.length.toString().padStart(2, "0")}</span>
            </div>
            {sources.length === 0 ? (
              <p className="empty-sidebar">Import a file to build your catalog.</p>
            ) : (
              sources.map((source) => (
                <button
                  className="source-item"
                  key={source.id}
                  onClick={() => setSql(`SELECT * FROM ${source.table_name} LIMIT 100`)}
                  title={`Open ${source.table_name} in SQL editor`}
                >
                  <span className="table-icon">▦</span>
                  <span className="source-item-text">
                    <strong>{source.filename}</strong>
                    <small>{source.columns.length} columns · {formatNumber(source.row_count)} rows</small>
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="sidebar-bottom">
            <div className="local-note">
              <span className="shield-icon">◇</span>
              <div>
                <strong>Local-first</strong>
                <small>Data stays on this machine</small>
              </div>
            </div>
            <div className="sidebar-footer">FIORA ANALYTICA ECOSYSTEM</div>
          </div>
        </aside>

        <main className="main-area">
          <div className="breadcrumb">
            <span>WORKSPACE</span><span className="slash">/</span>
            <strong>{tab === "query" ? "Query Lab" : tab === "graph" ? "Knowledge Graph" : tab === "simulation" ? "Simulator" : "AI Agent"}</strong>
            <span className="breadcrumb-right">Saved locally</span>
          </div>

          <nav className="tabs" aria-label="Workspace sections">
            <TabButton active={tab === "query"} onClick={() => setTab("query")}>⌘ Query Lab</TabButton>
            <TabButton active={tab === "graph"} onClick={() => setTab("graph")}>◈ Knowledge Graph</TabButton>
            <TabButton active={tab === "simulation"} onClick={() => setTab("simulation")}>◌ Simulator</TabButton>
            <TabButton active={tab === "agent"} onClick={() => setTab("agent")}>✳ AI Agent</TabButton>
          </nav>

          <div className="content">
            {tab === "query" && (
              <section className="query-layout">
                <div className="panel editor-panel">
                  <div className="panel-heading">
                    <div><span className="panel-kicker">SQL EDITOR</span><h1>Query your data</h1></div>
                    <span className="language-chip">DuckDB SQL</span>
                  </div>
                  <form onSubmit={runQuery}>
                    <label className="sr-only" htmlFor="sql-editor">SQL query</label>
                    <div className="editor-wrap">
                      <div className="line-numbers">1<br />2<br />3<br />4</div>
                      <textarea
                        id="sql-editor"
                        spellCheck={false}
                        value={sql}
                        onChange={(event) => setSql(event.target.value)}
                        aria-label="SQL query editor"
                      />
                    </div>
                    <div className="editor-actions">
                      <span className="muted small">Read-only · max 1,000 rows</span>
                      <button className="button button-primary" disabled={busy}>
                        {busy ? "Running…" : "▶ Run query"}
                      </button>
                    </div>
                  </form>
                </div>

                <div className="panel results-panel">
                  <div className="panel-heading compact">
                    <div><span className="panel-kicker">RESULTS</span><h2>Data preview</h2></div>
                    {queryResult && <span className="result-count">{queryResult.row_count} rows</span>}
                  </div>
                  {queryResult ? (
                    <>
                      {numericColumn && <ResultChart result={queryResult} numericColumn={numericColumn} />}
                      {queryResult.rows.length > 0 ? (
                        <div className="table-scroll">
                          <table>
                            <thead><tr>{queryResult.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
                            <tbody>
                              {queryResult.rows.slice(0, 100).map((row, index) => (
                                <tr key={index}>
                                  {queryResult.columns.map((column) => (
                                    <td key={column}>{String(row[column] ?? "null")}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : <div className="empty-state">The query returned no rows.</div>}
                    </>
                  ) : (
                    <div className="empty-state">
                      <div className="empty-icon">⌘</div>
                      <strong>Your results will appear here</strong>
                      <span>Import a data source, then run a query.</span>
                    </div>
                  )}
                </div>
              </section>
            )}

            {tab === "graph" && <KnowledgeGraph nodes={graph.nodes} edges={graph.edges} />}

            {tab === "simulation" && (
              <section className="simulation-layout">
                <div className="panel simulation-form-panel">
                  <div className="panel-heading">
                    <div><span className="panel-kicker">SCENARIO ENGINE</span><h1>Monte Carlo simulator</h1></div>
                    <span className="language-chip">Seedable</span>
                  </div>
                  <p className="muted description">Explore uncertainty with a reproducible distribution. This first version simulates one variable; it does not execute user-supplied code.</p>
                  <form className="form-grid" onSubmit={runSimulation}>
                    <label className="field full">
                      <span>Distribution</span>
                      <select value={distribution} onChange={(event) => setDistribution(event.target.value)}>
                        <option value="normal">Normal</option>
                        <option value="uniform">Uniform</option>
                        <option value="triangular">Triangular</option>
                      </select>
                    </label>
                    <label className="field">
                      <span>Iterations</span>
                      <input name="iterations" type="number" defaultValue="10000" min="100" max="100000" />
                    </label>
                    <label className="field">
                      <span>Random seed <small>optional</small></span>
                      <input name="seed" type="number" placeholder="e.g. 42" />
                    </label>
                    {distribution === "normal" ? (
                      <>
                        <label className="field"><span>Mean</span><input name="mean" type="number" defaultValue="100" step="any" /></label>
                        <label className="field"><span>Standard deviation</span><input name="stddev" type="number" defaultValue="15" min="0.000001" step="any" /></label>
                      </>
                    ) : (
                      <>
                        <label className="field"><span>Lower bound</span><input name="lower" type="number" defaultValue="0" step="any" /></label>
                        <label className="field"><span>Upper bound</span><input name="upper" type="number" defaultValue="200" step="any" /></label>
                        {distribution === "triangular" && <label className="field full"><span>Most likely value</span><input name="mode" type="number" defaultValue="100" step="any" /></label>}
                      </>
                    )}
                    <div className="field full"><button className="button button-primary" disabled={busy}>{busy ? "Simulating…" : "▶ Run simulation"}</button></div>
                  </form>
                </div>
                <div className="panel simulation-result">
                  <div className="panel-heading compact"><div><span className="panel-kicker">OUTCOME</span><h2>Distribution</h2></div></div>
                  {simulation ? <SimulationChart result={simulation} /> : <div className="empty-state"><div className="empty-icon">◌</div><strong>Run a scenario to see its range</strong><span>Percentiles and a histogram will appear here.</span></div>}
                </div>
              </section>
            )}

            {tab === "agent" && (
              <section className="agent-layout">
                <div className="panel agent-config">
                  <div className="panel-heading">
                    <div><span className="panel-kicker">MODEL CONNECTION</span><h1>Connect your model</h1></div>
                    <span className="language-chip">OpenAI-compatible</span>
                  </div>
                  <p className="muted description">Use an OpenAI-compatible API endpoint, your own API key, and any model exposed by that endpoint. Keys are sent for this request only and are not saved.</p>
                  <form className="form-grid" onSubmit={askAgent}>
                    <label className="field full"><span>API base URL</span><input value={providerUrl} onChange={(event) => setProviderUrl(event.target.value)} placeholder="https://api.example.com/v1" required /></label>
                    <label className="field full"><span>Model ID</span><input value={providerModel} onChange={(event) => setProviderModel(event.target.value)} placeholder="Enter a model name" required /></label>
                    <label className="field full"><span>API key <small>not stored</small></span><input type="password" autoComplete="off" value={providerKey} onChange={(event) => setProviderKey(event.target.value)} placeholder="Paste key for this session" required /></label>
                    <label className="field full"><span>Ask about your catalog</span><textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="What sources and possible relationships have been detected?" rows={4} required /></label>
                    <div className="field full"><button className="button button-primary" disabled={busy}>{busy ? "Thinking…" : "✳ Ask Strata"}</button></div>
                  </form>
                  <p className="fine-print">Only catalog metadata and your prompt are sent to the configured provider. Source rows are not sent. Use a provider endpoint you trust.</p>
                </div>
                <div className="panel agent-answer">
                  <div className="panel-heading compact"><div><span className="panel-kicker">ASSISTANT</span><h2>Workspace context</h2></div></div>
                  {answer ? <div className="answer-text">{answer}</div> : <div className="empty-state"><div className="empty-icon">✳</div><strong>Grounded in your data catalog</strong><span>The assistant receives schema and relationship metadata—not data rows.</span></div>}
                </div>
              </section>
            )}
          </div>

          <footer className="statusbar">
            <span className="status-left"><span className="status-dot" /> {status || "Ready"}</span>
            <span>LOCAL ENGINE · DUCKDB</span>
            <span>UTF-8</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button className={`tab-button${active ? " active" : ""}`} onClick={onClick}>{children}</button>;
}

function ResultChart({ result, numericColumn }: { result: QueryResult; numericColumn: string }) {
  const labelColumn = result.columns.find((column) => column !== numericColumn);
  const values = result.rows.slice(0, 12).map((row, index) => ({
    label: labelColumn ? String(row[labelColumn] ?? index + 1) : String(index + 1),
    value: Number(row[numericColumn]) || 0,
  }));
  const maximum = Math.max(...values.map((item) => Math.abs(item.value)), 1);
  return (
    <div className="bar-chart" aria-label={`Chart of ${numericColumn}`}>
      {values.map((item, index) => (
        <div className="bar-column" key={`${item.label}-${index}`} title={`${item.label}: ${item.value}`}>
          <div className="bar-track"><div className="bar-fill" style={{ height: `${Math.max(3, Math.abs(item.value) / maximum * 100)}%` }} /></div>
          <span>{item.label.slice(0, 10)}</span>
        </div>
      ))}
    </div>
  );
}

function KnowledgeGraph({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }) {
  const datasets = nodes.filter((node) => node.kind === "dataset");
  const columns = nodes.filter((node) => node.kind === "column");
  const relationships = edges.filter((edge) => edge.kind === "possible_foreign_key");
  return (
    <section className="graph-layout">
      <div className="panel graph-header">
        <div className="panel-heading compact">
          <div><span className="panel-kicker">LIVE CATALOG</span><h1>Knowledge graph</h1></div>
          <div className="graph-stats"><span>{datasets.length} datasets</span><span>{columns.length} fields</span><span>{relationships.length} inferred links</span></div>
        </div>
        <p className="muted description">The catalog refreshes when sources are added. Join candidates are heuristics based on matching <code>*_id</code> and <code>id</code> fields; verify them before use.</p>
      </div>
      {datasets.length === 0 ? (
        <div className="panel empty-state graph-empty"><div className="empty-icon">◈</div><strong>Your graph starts with a data source</strong><span>Import a file to inspect its fields and inferred links.</span></div>
      ) : (
        <div className="graph-columns">
          <div className="panel graph-card">
            <div className="section-label"><span>DATASETS</span><span>{datasets.length.toString().padStart(2, "0")}</span></div>
            {datasets.map((node) => (
              <div className="graph-dataset" key={node.id}>
                <div className="dataset-title"><span className="table-icon">▦</span><strong>{node.label}</strong></div>
                <small>{formatNumber(node.row_count ?? 0)} records</small>
                <div className="graph-field-list">
                  {columns.filter((column) => column.table_name === node.table_name).map((column) => (
                    <div className="graph-field" key={column.id}><span>{column.label}</span><small>{column.data_type}</small></div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="panel graph-card relationship-card">
            <div className="section-label"><span>INFERRED RELATIONSHIPS</span><span>{relationships.length.toString().padStart(2, "0")}</span></div>
            {relationships.length === 0 ? <div className="empty-inline">No join candidates found yet. Add another source with matching ID fields.</div> : relationships.map((edge) => {
              const from = nodes.find((node) => node.id === edge.source);
              const to = nodes.find((node) => node.id === edge.target);
              return <div className="relationship-row" key={`${edge.source}-${edge.target}`}><span>{from?.label}</span><b>→</b><span>{to?.label}</span><small>heuristic</small></div>;
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function SimulationChart({ result }: { result: Simulation }) {
  const maxCount = Math.max(...result.histogram.map((item) => item.count), 1);
  return (
    <div className="simulation-outcome">
      <div className="metric-grid">
        <Metric label="Expected value" value={formatNumber(result.mean)} />
        <Metric label="5th percentile" value={formatNumber(result.p5)} />
        <Metric label="Median" value={formatNumber(result.p50)} />
        <Metric label="95th percentile" value={formatNumber(result.p95)} />
      </div>
      <div className="simulation-chart" aria-label="Monte Carlo outcome histogram">
        {result.histogram.map((bin, index) => <div key={index} className="sim-bar-wrap" title={`${formatNumber(bin.start)}–${formatNumber(bin.end)}: ${bin.count}`}><div className="sim-bar" style={{ height: `${Math.max(2, bin.count / maxCount * 100)}%` }} /></div>)}
      </div>
      <div className="chart-caption"><span>{formatNumber(result.min)}</span><span>{result.iterations.toLocaleString()} iterations · {result.distribution}</span><span>{formatNumber(result.max)}</span></div>
      <div className="simulation-disclaimer">Illustrative statistical output, not a forecast or financial advice.</div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="metric"><span>{label}</span><strong>{value}</strong></div>;
}

export default App;
