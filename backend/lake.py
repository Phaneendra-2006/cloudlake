import os, boto3, duckdb, sqlglot
from sqlglot import exp
from pyiceberg.catalog.sql import SqlCatalog
from pyiceberg.exceptions import NoSuchTableError
from pyiceberg.expressions import EqualTo
from db import url
from botocore.config import Config

bucket = os.environ["BUCKET"]
endpoint = os.getenv("S3_ENDPOINT") or None
s3 = boto3.client(
    "s3", endpoint_url=endpoint, config=Config(s3={"addressing_style": "path"})
)
props = {"s3.region": os.environ["AWS_DEFAULT_REGION"]}
if endpoint:
    props["s3.endpoint"] = endpoint
for k in ("access-key-id", "secret-access-key", "session-token"):
    val = os.getenv("AWS_" + k.upper().replace("-", "_"))
    if val:
        props["s3." + k] = val
catalog = SqlCatalog(
    "lake",
    uri=os.getenv("CATALOG_URL") or url.rsplit("/", 1)[0] + "/iceberg",
    warehouse="s3://" + bucket + "/warehouse",
    **props,
)


def init():
    if endpoint and not any(b["Name"] == bucket for b in s3.list_buckets()["Buckets"]):
        s3.create_bucket(Bucket=bucket)
    s3.head_bucket(Bucket=bucket)
    catalog.create_namespace_if_not_exists("sales")


def identifier(i):
    return "sales.orders_" + str(i)


def load(i):
    return catalog.load_table(identifier(i))


def snapshots(t):
    return [
        dict(
            id=str(s.snapshot_id),
            time=s.timestamp_ms,
            operation=s.summary.operation.value,
            rows=s.summary.get("total-records"),
            run=s.summary.get("run-id"),
        )
        for s in reversed(t.snapshots())
    ]


def commit(i, run, data):
    try:
        t = load(i)
    except NoSuchTableError:
        t = catalog.create_table(identifier(i), schema=data.schema)
    for snap in snapshots(t):
        if snap["run"] == str(run):
            return snap["id"]
    with t.transaction() as tx:
        with tx.update_schema() as change:
            change.union_by_name(data.schema)
        tx.overwrite(data, snapshot_properties={"run-id": str(run)})
    return str(t.current_snapshot().snapshot_id)


def mutate(i, order, amount):
    t = load(i)
    pred = EqualTo("order_id", order)
    old = t.scan(row_filter=pred).to_arrow()
    if not old.num_rows:
        raise ValueError("Order absent")
    if amount is None:
        t.delete(pred)
    else:
        import pyarrow as pa

        row = old.to_pylist()[0]
        row["amount"] = amount
        t.overwrite(
            pa.Table.from_pylist([row], schema=old.schema), overwrite_filter=pred
        )
    return str(t.current_snapshot().snapshot_id)


def read(i, snapshot=None):
    t = load(i)
    return t.scan(snapshot_id=int(snapshot) if snapshot else None).to_arrow()


def query(data, sql):
    trees = sqlglot.parse(sql, read="duckdb")
    if len(trees) != 1 or not isinstance(trees[0], exp.Select):
        raise ValueError("Use one SELECT from orders")
    q = trees[0]
    tables = list(q.find_all(exp.Table))
    if (
        len(tables) != 1
        or tables[0].name != "orders"
        or tables[0].db
        or tables[0].catalog
        or not isinstance(tables[0].this, exp.Identifier)
    ):
        raise ValueError("Only orders is available")
    allowed = {
        "SUM",
        "COUNT",
        "AVG",
        "MIN",
        "MAX",
        "ROUND",
        "DATE_TRUNC",
        "TIMESTAMP_TRUNC",
        "COALESCE",
        "LOWER",
        "UPPER",
        "CAST",
    }
    if (
        any(f.sql_name() not in allowed for f in q.find_all(exp.Func))
        or any(q.find_all(exp.Join))
        or any(q.find_all(exp.Subquery))
    ):
        raise ValueError("Unsupported SQL function or join")
    with duckdb.connect(
        config={"enable_external_access": False, "threads": 2, "memory_limit": "256MB"}
    ) as con:
        con.register("orders", data)
        result = con.execute(
            "SELECT * FROM ("
            + q.sql(dialect="duckdb", comments=False)
            + ") t LIMIT 250"
        )
        return result.to_arrow_table().to_pylist()
