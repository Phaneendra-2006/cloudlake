import os, uuid, jwt, datetime as dt, json
from contextlib import asynccontextmanager
from typing import Literal
from decimal import Decimal
from fastapi import FastAPI, Depends, HTTPException, UploadFile, Form
from fastapi.security import HTTPBearer
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from db import Session, Dataset, Run, User, Event, public, now
from quality import validate
import lake


@asynccontextmanager
async def lifespan(app):
    lake.init()
    yield


app = FastAPI(title="CloudLake", lifespan=lifespan)
secret = os.environ["JWT_SECRET"]
hasher = PasswordHasher()


def session():
    with Session() as db:
        yield db


DB = Depends(session)


@app.get("/health")
def health(db=DB):
    db.execute(text("SELECT 1"))
    lake.s3.head_bucket(Bucket=lake.bucket)
    return {"status": "ready"}


class Credentials(BaseModel):
    name: str = Field(pattern=r"^[a-zA-Z0-9_-]{3,40}$")
    password: str = Field(min_length=10, max_length=128)


@app.post("/api/register")
def register(c: Credentials, db=DB):
    first = db.get(User, 1) is None
    u = User(
        name=c.name,
        password=hasher.hash(c.password),
        role="admin" if first else "viewer",
    )
    if first:
        u.id = 1
    db.add(u)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Account exists or bootstrap in progress")
    return login(c, db)


@app.post("/api/login")
def login(c: Credentials, db=DB):
    u = db.query(User).filter_by(name=c.name).first()
    try:
        if u and hasher.verify(u.password, c.password):
            return dict(
                user=public(u),
                token=jwt.encode(
                    dict(
                        sub=str(u.id),
                        exp=dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3),
                    ),
                    secret,
                    algorithm="HS256",
                ),
            )
    except VerificationError:
        pass
    raise HTTPException(401, "Check account and password")


def current(auth=Depends(HTTPBearer()), db=DB):
    try:
        u = db.get(
            User, int(jwt.decode(auth.credentials, secret, algorithms=["HS256"])["sub"])
        )
        if u:
            return u
    except jwt.InvalidTokenError:
        pass
    raise HTTPException(401, "Sign in again")


U = Depends(current)


def require(ok):
    if not ok:
        raise HTTPException(403, "Insufficient permission")


def access(db, u, i, write=False):
    d = db.get(Dataset, i)
    if not d:
        raise HTTPException(404, "Unknown dataset")
    require(
        u.role == "admin"
        or (u.id == d.owner and (not write or u.role == "editor"))
        or (not write and d.config.get("shared"))
    )
    return d


def audit(db, u, message):
    db.add(Event(actor=u.id, message=message))
    db.commit()
    print(json.dumps({"actor": u.id, "message": message}), flush=True)


@app.get("/api/users")
def users(u=U, db=DB):
    require(u.role == "admin")
    return [public(x) for x in db.query(User)]


@app.patch("/api/users/{i}")
def role(i: int, role: Literal["viewer", "editor", "admin"], u=U, db=DB):
    require(u.role == "admin" and i != u.id and db.get(User, i))
    db.get(User, i).role = role
    audit(db, u, f"User {i} role {role}")


class Feedback(BaseModel):
    note: str = Field(min_length=3, max_length=400)


@app.post("/api/feedback")
def feedback(body: Feedback, u=U, db=DB):
    db.add(Event(actor=u.id, message="Feedback · " + body.note))
    db.commit()
    return {"saved": True}


@app.get("/api/events")
def events(u=U, db=DB):
    q = db.query(Event)
    if u.role != "admin":
        q = q.filter_by(actor=u.id)
    return [public(e) for e in q.order_by(Event.id.desc()).limit(100)]


@app.get("/api/datasets")
def datasets(u=U, db=DB):
    return [
        public(d)
        for d in db.query(Dataset).order_by(Dataset.id.desc())
        if u.role == "admin" or d.owner == u.id or d.config.get("shared")
    ]


class Config(BaseModel):
    shared: bool = False
    allow_extra: bool = True


@app.patch("/api/datasets/{i}")
def configure(i: int, c: Config, u=U, db=DB):
    d = access(db, u, i, True)
    d.config = c.model_dump()
    audit(db, u, f"Dataset {i} configuration changed")
    return public(d)


@app.get("/api/sample")
def sample():
    return FileResponse("sales.csv", filename="sales.csv")


def enqueue(db, u, d, raw, filename):
    db.flush()
    if (
        db.query(Run)
        .filter(Run.dataset == d.id, Run.status.in_(["queued", "running"]))
        .first()
    ):
        raise HTTPException(409, "Run already active")
    key = f"raw/{d.id}/{uuid.uuid4().hex}"
    try:
        lake.s3.put_object(Bucket=lake.bucket, Key=key, Body=raw)
    except Exception:
        audit(db, u, f"Storage failure for dataset {d.id}")
        raise HTTPException(503, "Raw storage unavailable")
    r = Run(dataset=d.id, actor=u.id, path=key, filename=filename)
    db.add(r)
    audit(db, u, f"Queued dataset {d.id}")
    return public(r)


@app.post("/api/demo")
def demo(u=U, db=DB):
    require(u.role != "viewer")
    d = Dataset(
        owner=u.id,
        name="Northwind · Sample sales",
        source="sample",
        config={"shared": True, "allow_extra": True},
    )
    db.add(d)
    return enqueue(db, u, d, open("sales.csv", "rb").read(), "sales.csv")


def filedata(file):
    raw = file.file.read(10 * 1024**2 + 1)
    if (
        not raw
        or len(raw) > 10 * 1024**2
        or not file.filename.lower().endswith((".csv", ".json"))
    ):
        raise HTTPException(422, "Expected CSV or JSON up to 10 MiB")
    return raw


@app.post("/api/preview")
def preview(file: UploadFile, u=U):
    require(u.role != "viewer")
    try:
        t, r = validate(filedata(file), file.filename)
        return dict(report=r, rows=t.slice(0, 5).to_pylist())
    except (ValueError, TypeError):
        raise HTTPException(422, "Check file and column names against sample")


@app.post("/api/uploads")
def upload(file: UploadFile, dataset: int = Form(0), u=U, db=DB):
    require(u.role != "viewer")
    raw = filedata(file)
    if dataset:
        d = access(db, u, dataset, True)
        require(d.source == "upload")
    else:
        d = Dataset(owner=u.id, name=file.filename[:90], source="upload")
        db.add(d)
    return enqueue(db, u, d, raw, file.filename[:255])


@app.get("/api/datasets/{i}")
def detail(i: int, u=U, db=DB):
    d = access(db, u, i)
    runs = [
        public(r) for r in db.query(Run).filter_by(dataset=i).order_by(Run.id.desc())
    ]
    try:
        snaps = lake.snapshots(lake.load(i))
    except lake.NoSuchTableError:
        snaps = []
    return dict(
        dataset=public(d), runs=runs, snapshots=snaps, table=lake.identifier(i),
        storage="Local S3" if lake.endpoint else "Amazon S3",
        region=None if lake.endpoint else os.environ["AWS_DEFAULT_REGION"],
    )


@app.post("/api/retry/{rid}")
def retry(rid: int, u=U, db=DB):
    r = db.get(Run, rid)
    if not r:
        raise HTTPException(404)
    access(db, u, r.dataset, True)
    require(
        r.status == "failed"
        or (r.status == "running" and now() - r.updated > dt.timedelta(minutes=10))
    )
    require(
        db.query(Run).filter_by(dataset=r.dataset).order_by(Run.id.desc()).first().id
        == rid
    )
    r.status = "queued"
    r.error = None
    audit(db, u, f"Retry {rid}")


class Query(BaseModel):
    sql: str = Field(min_length=1, max_length=2000)
    snapshot: str | None = None


@app.post("/api/datasets/{i}/query")
def query(i: int, q: Query, u=U, db=DB):
    access(db, u, i)
    try:
        return lake.query(lake.read(i, q.snapshot), q.sql)
    except Exception:
        raise HTTPException(422, "Check snapshot, columns and supported SELECT syntax")


@app.get("/api/datasets/{i}/analytics")
def analytics(i: int, snapshot: str | None = None, u=U, db=DB):
    access(db, u, i)
    data = lake.read(i, snapshot)
    return {
        key: lake.query(
            data,
            f"SELECT {col} AS label, sum(amount) AS revenue FROM orders WHERE payment_status='Paid' GROUP BY 1 ORDER BY {sort}",
        )
        for key, col, sort in [
            ("cities", "city", "2 DESC"),
            ("products", "product", "2 DESC"),
            ("trend", "date_trunc('month',order_date)", "1"),
        ]
    }


class Change(BaseModel):
    order_id: str
    amount: Decimal | None = Field(default=None, gt=0, max_digits=14, decimal_places=2)


@app.post("/api/datasets/{i}/orders/{action}")
def edit(i: int, action: Literal["update", "delete"], c: Change, u=U, db=DB):
    access(db, u, i, True)
    if action == "update" and not c.amount:
        raise HTTPException(422, "Enter amount")
    try:
        snap = lake.mutate(i, c.order_id, c.amount if action == "update" else None)
    except ValueError:
        raise HTTPException(404, "Check order ID")
    audit(db, u, f"{action} dataset {i} snapshot {snap}")
    return snap
