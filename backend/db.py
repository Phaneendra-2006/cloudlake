import os, datetime as dt
from sqlalchemy import (
    create_engine,
    Column,
    Integer,
    String,
    JSON,
    DateTime,
    ForeignKey,
    Text,
)
from sqlalchemy.orm import declarative_base, sessionmaker

url = (
    os.getenv("MYSQL_URL")
    or "mysql+pymysql://lake:" + os.environ["DB_PASSWORD"] + "@mysql/cloudlake"
)
engine = create_engine(url, pool_pre_ping=True)
Session = sessionmaker(engine, expire_on_commit=False)
Base = declarative_base()


def now():
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


class Row(Base):
    __abstract__ = True
    id = Column(Integer, primary_key=True)
    created = Column(DateTime, default=now)


class User(Row):
    __tablename__ = "users"
    name = Column(String(64), unique=True)
    password = Column(Text)
    role = Column(String(20))
    settings = Column(JSON, default=dict)


class Dataset(Row):
    __tablename__ = "datasets"
    owner = Column(Integer, ForeignKey("users.id"))
    name = Column(String(90))
    source = Column(String(20))
    config = Column(JSON, default=dict)


class Run(Row):
    __tablename__ = "runs"
    dataset = Column(Integer, ForeignKey("datasets.id"))
    actor = Column(Integer, ForeignKey("users.id"))
    filename = Column(String(255))
    path = Column(String(255))
    status = Column(String(30), default="queued")
    report = Column(JSON)
    snapshot = Column(String(30))
    error = Column(Text)
    updated = Column(DateTime, default=now, onupdate=now)


class Event(Row):
    __tablename__ = "events"
    actor = Column(Integer, ForeignKey("users.id"))
    message = Column(Text)


def public(row):
    return {
        c.name: getattr(row, c.name)
        for c in row.__table__.columns
        if c.name not in ("password", "path")
    }
