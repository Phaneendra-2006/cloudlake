"""Live integration exercise against the disposable local stack."""

import secrets, httpx, time, csv, json
from db import Session, User
from argon2 import PasswordHasher

name = "qa_" + secrets.token_hex(5)
pw = secrets.token_urlsafe(24)
with Session() as db:
    u = User(name=name, password=PasswordHasher().hash(pw), role="editor")
    if db.get(User, 1) is None and db.get(User, 2) is None:
        u.id = 2
    db.add(u)
    db.commit()

client = httpx.Client(base_url="http://localhost:8000/api/", timeout=45)


def call(path, **kwargs):
    r = client.request("POST" if kwargs else "GET", path, **kwargs)
    if r.is_error:
        print(path, r.status_code, r.text[:200])
    r.raise_for_status()
    return r.json()


client.headers["Authorization"] = (
    "Bearer " + call("login", json=dict(name=name, password=pw))["token"]
)
assert client.get("users").status_code == 403


def wait(i, status="complete"):
    for _ in range(50):
        d = call("datasets/" + str(i))
        r = d["runs"][0]
        if r["status"] in ("complete", "failed"):
            print(i, r["status"], r["error"], r["snapshot"], flush=True)
            assert r["status"] == status
            return d
        time.sleep(1)
    raise TimeoutError()


data = open("sales.csv", "rb").read()
files = {"file": ("sales.csv", data)}
assert call("preview", files=files)["report"]["valid"] == 120
i = call("uploads", files=files)["dataset"]
base = f"datasets/{i}/"
d = wait(i)
snap = d["snapshots"][0]["id"]


def query(sql, s=None):
    return call(base + "query", json=dict(sql=sql, snapshot=s))


sql = "select amount from orders where order_id='ORD-1001'"
print(query(sql), call(base + "analytics")["trend"])
assert float(query(sql)[0]["amount"]) == 249
call(base + "orders/update", json=dict(order_id="ORD-1001", amount=999))
assert float(query(sql)[0]["amount"]) == 999
assert float(query(sql, snap)[0]["amount"]) == 249
call(base + "orders/delete", json=dict(order_id="ORD-1001"))
assert query(sql) == []
row = next(csv.DictReader(open("sales.csv")))
row["channel"] = "online"
call("uploads", files={"file": ("new.json", json.dumps([row]))}, data={"dataset": i})
assert len(wait(i)["snapshots"]) >= 4
assert query("select channel from orders")[0]["channel"] == "online"
call("uploads", files={"file": ("bad.csv", "no,orders")}, data={"dataset": i})
wait(i, "failed")
assert query("select channel from orders")[0]["channel"] == "online"
print(
    "PASS login, role, preview, ingest, analytics, update, time travel, delete, evolution, failed replacement"
)
