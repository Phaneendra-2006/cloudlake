import csv, json, io, re
from datetime import date
from decimal import Decimal, InvalidOperation
import pyarrow as pa
import pyarrow.parquet as pq

FIELDS = "order_id customer_id product category amount quantity city order_date payment_status".split()


def validate(raw, filename, allow_extra=True):
    text = raw.decode("utf-8-sig")
    if filename.lower().endswith(".csv"):
        reader = csv.DictReader(io.StringIO(text))
        if len(set(reader.fieldnames or [])) != len(reader.fieldnames or []):
            raise ValueError("Duplicate headers")
        rows = list(reader)
    else:
        rows = json.loads(text)
    if (
        not isinstance(rows, list)
        or not rows
        or not all(isinstance(r, dict) for r in rows)
    ):
        raise ValueError("Expected a nonempty list of orders")
    keys = set().union(*(r.keys() for r in rows))
    if (
        not keys.issuperset(FIELDS)
        or len(keys) > 32
        or any(
            not isinstance(k, str) or not re.fullmatch("[a-z][a-z0-9_]{0,49}", k)
            for k in keys
        )
    ):
        raise ValueError("Check column names against the sample")
    extra = sorted(keys - set(FIELDS))
    if extra and not allow_extra:
        raise ValueError("Additional columns disabled")
    clean, seen, issues = [], set(), []
    missing = duplicates = invalid = 0
    for i, row in enumerate(rows, 1):
        r = {
            k: str(row.get(k)).strip() if row.get(k) is not None else ""
            for k in FIELDS + extra
        }
        absent = [k for k in FIELDS if not r[k]]
        missing += len(absent)
        try:
            if absent:
                raise ValueError("Missing " + ", ".join(absent))
            a = Decimal(r["amount"])
            if (
                not a.is_finite()
                or not 0 < a < 10**12
                or a != a.quantize(Decimal(".01"))
            ):
                raise ValueError("Invalid amount")
            r["amount"] = a.quantize(Decimal(".01"))
            r["quantity"] = int(r["quantity"])
            if not 0 < r["quantity"] <= 1000000 or r["payment_status"] not in (
                "Paid",
                "Pending",
                "Refunded",
            ):
                raise ValueError("Invalid quantity or status")
            r["order_date"] = date.fromisoformat(r["order_date"])
        except (ValueError, InvalidOperation):
            invalid += 1
            issues.append(
                [
                    i,
                    "Missing " + ", ".join(absent)
                    if absent
                    else "Invalid amount, date, quantity or status",
                ]
            )
            continue
        if r["order_id"] in seen:
            duplicates += 1
            issues.append([i, "Duplicate order"])
            continue
        seen.add(r["order_id"])
        clean.append(r)
    schema = pa.schema(
        [
            (
                k,
                {
                    "amount": pa.decimal128(14, 2),
                    "quantity": pa.int64(),
                    "order_date": pa.date32(),
                }.get(k, pa.string()),
            )
            for k in FIELDS + extra
        ]
    )
    table = pa.Table.from_pylist(clean, schema=schema)
    return table, dict(
        total=len(rows),
        valid=len(clean),
        invalid=invalid,
        duplicates=duplicates,
        missing=missing,
        issues=issues[:30],
        schema={f.name: str(f.type) for f in schema},
    )


def baseline(raw, filename):
    table, report = validate(raw, filename)
    buf = io.BytesIO()
    pq.write_table(table, buf)
    return buf.getvalue(), report
