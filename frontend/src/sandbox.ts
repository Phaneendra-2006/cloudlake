import Papa from "papaparse";
import init from "sql.js";
import wasm from "sql.js/dist/sql-wasm.wasm?url";
declare const SALES: string;
const engine = init({ locateFile: () => wasm });
type Row = Record<string, any>;
const fields = SALES.split(/\r?\n/)[0].split(",");
const users = [
  { id: 1, name: "Demo admin", role: "admin" },
  { id: 2, name: "Analyst", role: "viewer" },
  { id: 3, name: "Data engineer", role: "editor" },
];
const events: Row[] = [],
  sets: Row[] = [];
function log(action: string) {
  events.unshift({ time: new Date().toISOString(), action });
}
function validate(input: Row[], extra = true) {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > 5000 ||
    input.some((r) => !r || typeof r !== "object" || Array.isArray(r))
  )
    throw Error("Use 1–5000 order records.");
  const keys = Array.from(new Set(input.flatMap((r) => Object.keys(r))));
  if (
    fields.some((k) => !keys.includes(k)) ||
    keys.length > 32 ||
    keys.some((k) => !/^([a-z][a-z0-9_]{0,49})$/.test(k)) ||
    (!extra && keys.length > fields.length)
  )
    throw Error("Check columns against the sample sales CSV.");
  const schema = Object.fromEntries(
    keys.map((k) => [
      k,
      k === "amount" ? "REAL" : k === "quantity" ? "INTEGER" : "TEXT",
    ]),
  );
  const rows: Row[] = [],
    seen = new Set(),
    issues: any[] = [];
  let missing = 0,
    invalid = 0,
    duplicates = 0;
  input.forEach((raw, i) => {
    const r = Object.fromEntries(
      keys.map((k) => [k, String(raw[k] ?? "").trim()]),
    ) as Row;
    const empty = fields.filter((k) => !r[k]);
    missing += empty.length;
    const date = new Date(r.order_date);
    if (
      empty.length ||
      !/^\d+(\.\d{1,2})?$/.test(r.amount) ||
      !(+r.amount > 0 && +r.amount < 1e12) ||
      !/^\d+$/.test(r.quantity) ||
      !(+r.quantity > 0 && +r.quantity <= 1e6) ||
      !["Paid", "Pending", "Refunded"].includes(r.payment_status) ||
      isNaN(+date) ||
      date.toISOString().slice(0, 10) !== r.order_date
    ) {
      invalid++;
      issues.push([
        i + 1,
        empty.length
          ? "Missing " + empty.join(", ")
          : "Invalid amount, quantity, status or date",
      ]);
    } else if (seen.has(r.order_id)) {
      duplicates++;
      issues.push([i + 1, "Duplicate order ID"]);
    } else {
      seen.add(r.order_id);
      rows.push({ ...r, amount: +r.amount, quantity: +r.quantity });
    }
  });
  return {
    rows,
    report: {
      schema,
      missing,
      invalid,
      duplicates,
      total: input.length,
      valid: rows.length,
      issues: issues.slice(0, 30),
    },
  };
}
function publish(
  name: string,
  source: string,
  batch: ReturnType<typeof validate>,
  id = 0,
) {
  if (!batch.rows.length)
    throw Error("No valid orders. Existing versions preserved.");
  const s = sets.find((s) => s.dataset.id === id) ?? {
    dataset: {
      id: sets.length + 1,
      name,
      source,
      owner: 1,
      config: { shared: false, allow_extra: true },
    },
    table: "orders",
    storage: "Browser memory",
    runs: [],
    snapshots: [],
    history: new Map(),
  };
  if (!id) sets.unshift(s);
  const version = "v" + (s.snapshots.length + 1),
    time = new Date().toISOString();
  s.history.set(version, batch.rows);
  s.snapshots.unshift({
    id: version,
    time,
    rows: batch.rows.length,
    operation: name,
  });
  s.runs.unshift({
    id: version,
    filename: name,
    status: "success",
    created: time,
    snapshot: version,
    report: batch.report,
  });
  log(name + " · " + version + " · " + batch.rows.length + " rows");
  return { dataset: s.dataset.id };
}
function csv(text: string) {
  const parsed = Papa.parse<Row>(text, {
    header: true,
    skipEmptyLines: "greedy",
  });
  if (
    parsed.errors.length ||
    (parsed.meta.renamedHeaders &&
      Object.keys(parsed.meta.renamedHeaders).length)
  )
    throw Error("Check CSV headers and row lengths.");
  return parsed.data;
}
function sample() {
  return publish("Sales.csv", "sample", validate(csv(SALES)));
}
sample();
async function query(rows: Row[], sql: string) {
  const q = sql.trim().replace(/;$/, "");
  if (!/^select\s/i.test(q) || q.includes(";"))
    throw Error("Enter one SELECT statement.");
  const db = new (await engine).Database();
  try {
    const keys = Object.keys(rows[0]);
    db.run(
      "CREATE TABLE orders (" +
        keys
          .map(
            (k) =>
              '"' +
              k +
              '" ' +
              (typeof rows[0][k] === "number" ? "REAL" : "TEXT"),
          )
          .join(",") +
        ")",
    );
    const insert = db.prepare(
      "INSERT INTO orders VALUES (" + keys.map(() => "?").join(",") + ")",
    );
    for (const row of rows) insert.run(keys.map((k) => row[k]));
    insert.free();
    const result = db.exec("SELECT * FROM (" + q + "\n) LIMIT 250")[0];
    return (
      result?.values.map((v) =>
        Object.fromEntries(result.columns.map((k, i) => [k, v[i]])),
      ) ?? []
    );
  } finally {
    db.close();
  }
}
export async function request(url: string, body: any, method: string) {
  const [path, params] = url.split("?"),
    [, id, action, op] = path.split("/");
  const s = sets.find((x) => x.dataset.id === Number(id));
  if (path === "datasets") return sets.map((x) => x.dataset);
  if (path === "demo") return sample();
  if (path === "events") return [...events];
  if (path === "feedback") {
    log("Local feedback · " + body.note);
    return;
  }
  if (path === "users") {
    if (id) {
      const u = users.find((x) => x.id === +id)!;
      u.role = new URLSearchParams(params).get("role")!;
      log(u.name + " → " + u.role);
    }
    return [...users];
  }
  if (path === "preview" || path === "uploads") {
    const file = body.get("file") as File;
    if (file.size > 2000000) throw Error("Use a sample under 2 MB.");
    const text = await file.text(),
      target = Number(body.get("dataset"));
    const batch = validate(
      /\.csv$/i.test(file.name) ? csv(text) : JSON.parse(text),
      sets.find((x) => x.dataset.id === target)?.dataset.config.allow_extra,
    );
    return path === "preview"
      ? { ...batch, rows: batch.rows.slice(0, 5) }
      : publish(file.name, "upload", batch, target);
  }
  if (!s) throw Error("Choose a dataset.");
  if (method === "PATCH") {
    s.dataset.config = body;
    log("Updated demo settings");
    return;
  }
  if (!action) return { ...s };
  const rows: Row[] = s.history.get(
    body?.snapshot ||
      new URLSearchParams(params).get("snapshot") ||
      s.snapshots[0].id,
  );
  if (action === "query") {
    const result = await query(rows, body.sql);
    log("SELECT · " + result.length + " rows");
    return result;
  }
  if (action === "orders") {
    if (!rows.some((r) => r.order_id === body.order_id))
      throw Error("Unknown order ID.");
    const batch = validate(
      rows.flatMap((r) =>
        r.order_id !== body.order_id
          ? [r]
          : op === "delete"
            ? []
            : [{ ...r, amount: body.amount }],
      ),
    );
    if (batch.report.invalid) throw Error("Check the new amount.");
    return publish(op + " " + body.order_id, s.dataset.source, batch, +id);
  }
  function group(key: string) {
    const sums = new Map<string, number>();
    for (const r of rows)
      if (r.payment_status === "Paid") {
        const label = key === "month" ? r.order_date.slice(0, 7) : r[key];
        sums.set(label, (sums.get(label) || 0) + Math.round(r.amount * 100));
      }
    return Array.from(sums, ([label, n]) => ({ label, revenue: n / 100 })).sort(
      (a, b) =>
        key === "month"
          ? a.label.localeCompare(b.label)
          : b.revenue - a.revenue,
    );
  }
  return {
    trend: group("month"),
    cities: group("city"),
    products: group("product"),
  };
}
