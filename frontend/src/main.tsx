/// <reference types="vite/client" />
import { useState, useEffect } from "react";
const portfolio = import.meta.env.MODE === "portfolio";
import { createRoot } from "react-dom/client";
import {
  Layers3,
  Activity,
  ChartNoAxesCombined,
  Database,
  History,
  SquareTerminal,
  Users,
  LogOut,
  UploadCloud,
  RefreshCw,
  ArrowRight,
  Play,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import "./style.css";

const tabs = [
  "Overview",
  "Data & quality",
  "SQL workspace",
  "Snapshots",
  "Operations",
  "Access",
];
const icons = [
  ChartNoAxesCombined,
  Database,
  SquareTerminal,
  History,
  Activity,
  Users,
];
const money = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const logo = (
  <strong className="flex items-center gap-3 text-xl">
    <Layers3 color="#51dbc5" size={30} />
    CloudLake
  </strong>
);
function Table({ rows }: { rows: any[] }) {
  if (!rows.length) return <p>No rows to show.</p>;
  const keys = Object.keys(rows[0]);
  return (
    <div className="overflow-auto max-h-96">
      <table>
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {keys.map((k) => (
                <td key={k}>{String(r[k] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Ranking({ title, rows }: { title: string; rows: any[] }) {
  return (
    <section>
      <h2>{title}</h2>
      {rows.slice(0, 6).map((r) => (
        <div key={r.label} className="mt-4">
          <div className="flex justify-between">
            <span>{r.label}</span>
            <b>{money(+r.revenue)}</b>
          </div>
          <div className="bg-slate-100 h-2 rounded mt-2">
            <div
              className="bg-teal-500 h-full rounded"
              style={{ width: (100 * r.revenue) / rows[0].revenue + "%" }}
            />
          </div>
        </div>
      ))}
    </section>
  );
}
function App() {
  const [auth, A] = useState<any>(
      portfolio
        ? { user: { name: "Demo", role: "admin", id: 1 } }
        : JSON.parse(sessionStorage.auth || "null"),
    ),
    [register, R] = useState(false),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const [tab, T] = useState(0),
    [sets, S] = useState<any[]>([]),
    [id, I] = useState(0),
    [detail, D] = useState<any>(),
    [stats, G] = useState<any>(),
    [snap, H] = useState(""),
    [result, Q] = useState<any[]>([]),
    [logs, L] = useState<any[]>([]),
    [users, U] = useState<any[]>([]),
    [file, F] = useState<File>(),
    [preview, P] = useState<any>(),
    [tick, K] = useState(0);
  const [sql, Z] = useState(
    "SELECT city, SUM(amount) AS revenue\nFROM orders WHERE payment_status = 'Paid'\nGROUP BY city ORDER BY revenue DESC",
  );
  const path = "datasets/" + id,
    ds = detail?.dataset,
    runs = detail?.runs || [],
    run = runs[0],
    report = run?.report,
    versions = detail?.snapshots || [],
    head = versions[0]?.id,
    admin = auth?.user.role === "admin",
    edit =
      admin || (auth?.user.role === "editor" && auth.user.id === ds?.owner);
  function logout() {
    if (portfolio) return location.reload();
    sessionStorage.removeItem("auth");
    location.reload();
  }
  async function api(url: string, body?: any, method = body ? "POST" : "GET") {
    if (portfolio)
      return (await import("./sandbox")).request(url, body, method);
    const form = body instanceof FormData;
    const res = await fetch("/api/" + url, {
      method,
      headers: {
        ...(auth && { Authorization: "Bearer " + auth.token }),
        ...(!form && { "Content-Type": "application/json" }),
      },
      body: form ? body : JSON.stringify(body),
    });
    if (res.status === 401 && auth) logout();
    const data = await res.json().catch(() => null);
    if (!res.ok)
      throw Error(
        typeof data?.detail === "string"
          ? data.detail
          : data?.detail?.[0]?.msg ||
              "Request failed. Check Operations and Docker logs.",
      );
    return data;
  }
  async function act(fn: () => Promise<any>) {
    E("");
    B(true);
    try {
      await fn();
    } catch (e: any) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  function refresh() {
    K((x) => x + 1);
  }
  function select(i: number) {
    I(i);
    D(null);
    G(null);
    H("");
    Q([]);
    refresh();
  }
  useEffect(() => {
    if (!auth) return;
    let live = true;
    act(async () => {
      const list = await api("datasets");
      if (!live) return;
      S(list);
      if (!id && list.length) {
        select(list[0].id);
        return;
      }
      if (id) {
        const d = await api(path);
        if (live) D(d);
      }
      if (tab === 4) L(await api("events"));
      if (tab === 5 && admin) U(await api("users"));
    });
    return () => {
      live = false;
    };
  }, [auth, tick, id, tab]);
  useEffect(() => {
    if (["queued", "running"].includes(run?.status)) {
      let h = setTimeout(refresh, 1600);
      return () => clearTimeout(h);
    }
  }, [run]);
  useEffect(() => {
    let live = true;
    G(null);
    Q([]);
    if (head)
      act(async () => {
        const g = await api(
          path + "/analytics" + (snap ? "?snapshot=" + snap : ""),
        );
        if (live) G(g);
      });
    return () => {
      live = false;
    };
  }, [head, snap, id]);
  const alert = error && (
    <div role="alert" className="p-3 bg-rose-50 text-rose-800 rounded-lg my-3">
      {error}
    </div>
  );
  if (!auth)
    return (
      <div className="login">
        <div>
          {logo}
          <h1>
            From raw orders
            <br />
            to trusted sales.
          </h1>
          <p>
            Validate uploads, explore revenue and revisit any saved Iceberg
            snapshot.
          </p>
        </div>
        <section>
          <small>LOCAL WORKSPACE</small>
          <h2>{register ? "Create your account" : "Sign in to CloudLake"}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const c = Object.fromEntries(new FormData(e.currentTarget));
              act(async () => {
                const a = await api(register ? "register" : "login", c);
                sessionStorage.auth = JSON.stringify(a);
                A(a);
              });
            }}
          >
            <label>
              Username
              <input
                name="name"
                required
                pattern={"[a-zA-Z0-9_\\-]{3,40}"}
                placeholder="3–40 characters"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                required
                minLength={10}
                placeholder="At least 10 characters"
              />
            </label>
            {alert}
            <button disabled={busy}>
              {register ? "Create account" : "Sign in"} <ArrowRight size={17} />
            </button>
          </form>
          <button
            className="link"
            onClick={() => {
              R(!register);
              E("");
            }}
          >
            {register ? "Already registered? Sign in" : "Create an account"}
          </button>
          <p>
            The first local account manages access. Later accounts start as
            viewers.
          </p>
        </section>
      </div>
    );
  const trend =
    stats?.trend.map((r: any) => ({
      month: r.label.slice(0, 7),
      revenue: +r.revenue,
    })) || [];
  const total = trend.reduce((a: number, r: any) => a + r.revenue, 0);
  const demo = (
    <button
      disabled={busy}
      onClick={() =>
        act(async () => {
          const r = await api("demo", {});
          select(r.dataset);
          T(0);
        })
      }
    >
      Load sample sales
    </button>
  );
  return (
    <div className="shell">
      <aside>
        {logo}
        <small>WORKSPACE</small>
        <nav>
          {tabs.map((name, i) => {
            const Icon = icons[i];
            return i === 5 && !admin ? null : (
              <button
                key={i}
                className={tab === i ? "active" : ""}
                onClick={() => {
                  T(i);
                  E("");
                }}
              >
                <Icon size={18} />
                {name}
              </button>
            );
          })}
        </nav>
        <footer>
          <a
            href={
              portfolio
                ? "https://github.com/Phaneendra-2006/cloudlake"
                : "/docs"
            }
            target="_blank"
          >
            {portfolio ? "Project on GitHub ↗" : "API documentation ↗"}
          </a>
          <button onClick={logout}>
            <LogOut size={17} />
            {portfolio ? "Reset demo" : auth.user.name + " · " + auth.user.role}
          </button>
        </footer>
      </aside>
      <main>
        <header>
          <div>
            <small>SALES LAKEHOUSE</small>
            <h1>{tabs[tab]}</h1>
          </div>
          <div className="flex gap-2 flex-wrap">
            {sets.length > 0 && (
              <select
                aria-label="Dataset"
                value={id}
                onChange={(e) => select(+e.target.value)}
              >
                {sets.map((d) => (
                  <option key={d.id} value={d.id}>
                    #{d.id} · {d.name}
                  </option>
                ))}
              </select>
            )}
            <button title="Refresh" onClick={refresh}>
              <RefreshCw size={16} />
            </button>
          </div>
        </header>
        {portfolio && (
          <div className="mb-5 p-3 rounded-lg bg-teal-50 text-teal-900 text-sm">
            Interactive demo · SQLite in your browser. Uploads, versions, roles
            and feedback reset on reload. Use sample data only.{" "}
            <a
              className="underline"
              href="https://github.com/Phaneendra-2006/cloudlake/blob/main/backend/sales.csv"
            >
              Sample CSV ↗
            </a>
          </div>
        )}
        {alert}
        {ds && (
          <div className="flex flex-wrap items-center gap-3 mb-5">
            <code>{detail.table}</code>
            <em>
              {detail.storage}
              {detail.region && " · " + detail.region}
            </em>
            <em>{ds.source}</em>
            <em>{run?.status}</em>
            {head && (
              <select
                aria-label="Version"
                value={snap}
                onChange={(e) => H(e.target.value)}
              >
                <option value="">Latest snapshot</option>
                {versions.map((v: any) => (
                  <option key={v.id}>{v.id}</option>
                ))}
              </select>
            )}
          </div>
        )}
        {run?.error && (
          <section>
            Latest run failed · {run.error}. Any previous snapshot is still
            available.
          </section>
        )}
        {!id && tab === 0 && (
          <section>
            <h2>Explore your first dataset</h2>
            <p>Start with 124 synthetic orders or upload a sales file.</p>
            {auth.user.role !== "viewer" ? (
              <div className="flex gap-2 mt-5">
                {demo}
                <button onClick={() => T(1)}>Upload file</button>
              </div>
            ) : (
              <p>Ask an administrator to share a dataset.</p>
            )}
          </section>
        )}
        {tab === 0 && id > 0 && (
          <>
            {report && (
              <>
                <p>Latest ingestion · {report.total} input rows</p>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 my-4">
                  {["valid", "invalid", "duplicates", "missing"].map((k) => (
                    <section key={k}>
                      <small>
                        {k === "missing" ? "MISSING CELLS" : k.toUpperCase()}
                      </small>
                      <h1>{report[k]}</h1>
                    </section>
                  ))}
                </div>
              </>
            )}
            {stats ? (
              <>
                <section>
                  <small>PAID REVENUE · SELECTED SNAPSHOT</small>
                  <h1>{money(total)}</h1>
                  <ResponsiveContainer width="100%" height={255}>
                    <AreaChart
                      data={trend}
                      margin={{ top: 24, right: 35, left: 10 }}
                    >
                      <defs>
                        <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor="#14b8a6"
                            stopOpacity=".35"
                          />
                          <stop
                            offset="100%"
                            stopColor="#14b8a6"
                            stopOpacity=".02"
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke="#edf1f5" />
                      <XAxis
                        dataKey="month"
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis tickLine={false} axisLine={false} />
                      <Tooltip />
                      <Area
                        isAnimationActive={false}
                        dataKey="revenue"
                        type="monotone"
                        stroke="#098779"
                        strokeWidth={3}
                        fill="url(#fade)"
                        dot
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </section>
                <div className="grid lg:grid-cols-2 gap-5">
                  <Ranking title="Sales by city" rows={stats.cities} />
                  <Ranking title="Sales by product" rows={stats.products} />
                </div>
              </>
            ) : (
              <p>{busy ? "Loading…" : "Waiting for a published snapshot."}</p>
            )}
          </>
        )}
        {tab === 1 && (
          <>
            {auth.user.role !== "viewer" && (
              <section>
                <h2>Import sales</h2>
                <p>
                  CSV or JSON array ·{" "}
                  {portfolio ? "2 MB, 5000 rows" : "10 MiB maximum"} ·{" "}
                  <a href={portfolio ? "./sales.csv" : "/api/sample"} download>
                    Download template
                  </a>
                </p>
                <input
                  type="file"
                  accept=".csv,.json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    F(f);
                    P(null);
                    if (f)
                      act(async () => {
                        const b = new FormData();
                        b.append("file", f);
                        P(await api("preview", b));
                      });
                  }}
                />
                {preview && (
                  <>
                    <p>
                      {preview.report.valid} valid of {preview.report.total}{" "}
                      rows
                    </p>
                    <Table rows={preview.rows} />
                  </>
                )}
                <div className="flex gap-2 flex-wrap mt-4">
                  {[0, ...(edit && ds?.source === "upload" ? [id] : [])].map(
                    (i) => (
                      <button
                        key={i}
                        disabled={!file || busy || !preview}
                        onClick={() =>
                          act(async () => {
                            if (
                              i &&
                              !confirm("Replace current rows with this upload?")
                            )
                              return;
                            const b = new FormData();
                            b.append("file", file!);
                            b.append("dataset", String(i));
                            const r = await api("uploads", b);
                            select(r.dataset);
                            P(null);
                            F(undefined);
                            T(0);
                          })
                        }
                      >
                        <UploadCloud size={17} />
                        {i ? "Replace dataset" : "New dataset"}
                      </button>
                    ),
                  )}
                  {demo}
                </div>
              </section>
            )}
            {ds && edit && (
              <section>
                <h2>Pipeline settings</h2>
                {["shared", "allow_extra"].map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={ds.config[k] ?? k === "allow_extra"}
                      onChange={(e) => {
                        const v = e.target.checked;
                        act(async () => {
                          await api(path, { ...ds.config, [k]: v }, "PATCH");
                          refresh();
                        });
                      }}
                    />{" "}
                    {k === "shared"
                      ? "Share read access with all accounts"
                      : "Allow new text columns"}
                  </label>
                ))}
              </section>
            )}
            {report && (
              <section>
                <h2>Latest input schema</h2>
                <Table
                  rows={Object.entries(report.schema).map(([column, type]) => ({
                    column,
                    type,
                  }))}
                />
                <h2>Rejected rows · first 30</h2>
                <Table
                  rows={report.issues.map(([row, reason]: any) => ({
                    row,
                    reason,
                  }))}
                />
              </section>
            )}
          </>
        )}
        {tab === 2 && (
          <section>
            <h2>Query orders</h2>
            <p>One SELECT · up to 250 rows · selected snapshot</p>
            <textarea value={sql} onChange={(e) => Z(e.target.value)} />
            <button
              disabled={!head || busy}
              onClick={() =>
                act(async () =>
                  Q(
                    await api(path + "/query", { sql, snapshot: snap || null }),
                  ),
                )
              }
            >
              <Play size={16} />
              Run query
            </button>
            <Table rows={result} />
          </section>
        )}
        {tab === 3 && (
          <>
            <section>
              <h2>Snapshot history</h2>
              <p>
                Pick a version above to explore it in Overview or SQL workspace.
              </p>
              <Table
                rows={versions.map((v: any) => ({
                  ...v,
                  time: new Date(v.time).toLocaleString(),
                }))}
              />
            </section>
            {edit && head && !snap && (
              <section>
                <h2>Edit latest orders</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const b = Object.fromEntries(new FormData(e.currentTarget));
                    const action = b.amount ? "update" : "delete";
                    if (confirm(action + " " + b.order_id + "?"))
                      act(async () => {
                        await api(path + "/orders/" + action, {
                          ...b,
                          amount: b.amount || null,
                        });
                        refresh();
                      });
                  }}
                >
                  <input required name="order_id" placeholder="Order ID" />
                  <input
                    type="number"
                    step=".01"
                    min=".01"
                    name="amount"
                    placeholder="New amount · leave blank to delete"
                  />
                  <button>Review change</button>
                </form>
              </section>
            )}
          </>
        )}
        {tab === 4 && (
          <>
            <section>
              <h2>Pipeline runs · UTC</h2>
              <Table
                rows={runs.map(
                  ({
                    id,
                    filename,
                    status,
                    created,
                    error,
                    snapshot,
                  }: any) => ({
                    id,
                    filename,
                    status,
                    created,
                    error,
                    snapshot,
                  }),
                )}
              />
              {["failed", "running"].includes(run?.status) && (
                <button
                  onClick={() =>
                    act(async () => {
                      await api("retry/" + run.id, {});
                      refresh();
                    })
                  }
                >
                  Retry failed or stalled run
                </button>
              )}
            </section>
            <section>
              <h2>Activity · UTC</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const note = new FormData(form).get("note");
                  act(async () => {
                    await api("feedback", { note });
                    form.reset();
                    refresh();
                  });
                }}
              >
                <input
                  name="note"
                  required
                  minLength={3}
                  maxLength={400}
                  placeholder="Feedback for admins · omit personal data and secrets"
                />
                <button>Record feedback</button>
              </form>
              <Table rows={logs} />
            </section>
          </>
        )}
        {tab === 5 && admin && (
          <section>
            <h2>Workspace members</h2>
            {users.map((u) => (
              <div
                key={u.id}
                className="flex justify-between border-b border-slate-100 py-3 items-center"
              >
                {u.name}
                <select
                  disabled={auth.user.id === u.id}
                  value={u.role}
                  onChange={(e) => {
                    const r = e.target.value;
                    act(async () => {
                      await api("users/" + u.id + "?role=" + r, {}, "PATCH");
                      refresh();
                    });
                  }}
                >
                  {["viewer", "editor", "admin"].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
