from quality import baseline, validate
from lake import query, read
import csv, io, time, statistics
from concurrent.futures import ThreadPoolExecutor
from sys import argv
import pyarrow.parquet as pq

rows = list(csv.DictReader(open("sales.csv")))[:120]
buf = io.StringIO()
out = csv.DictWriter(buf, fieldnames=rows[0].keys())
out.writeheader()
for i in range(10000):
    out.writerow({**rows[i % 120], "order_id": str(i)})
start = time.perf_counter()
data, r = baseline(buf.getvalue().encode(), "load.csv")
assert r["valid"] == 10000
print("10k validation and Parquet ms", round(1000 * (time.perf_counter() - start)))
sql = "SELECT sum(amount) AS revenue FROM orders WHERE payment_status='Paid'"
blob, _ = baseline(open("sales.csv", "rb").read(), "sales.csv")


def measure(advanced):
    start = time.perf_counter()
    table = read(int(argv[1])) if advanced else pq.read_table(io.BytesIO(blob))
    total = query(table, sql)[0]["revenue"]
    return round(1000 * (time.perf_counter() - start), 2), total


for a in [False, True]:
    with ThreadPoolExecutor(4) as pool:
        result = list(pool.map(measure, [a] * 20))
    times = sorted(t for t, _ in result)
    assert len(set(v for _, v in result)) == 1
    if not a:
        expected = result[0][1]
    assert result[0][1] == expected
    print(
        "Iceberg" if a else "Parquet",
        expected,
        "median ms",
        statistics.median(times),
        "p95 ms",
        times[18],
    )
