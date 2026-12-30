from quality import baseline, validate
import io, pytest, json, csv
import pyarrow.parquet as pq


def test_baseline():
    blob, r = baseline(open("sales.csv", "rb").read(), "sales.csv")
    assert (r["total"], r["valid"], r["invalid"], r["duplicates"], r["missing"]) == (
        124,
        120,
        2,
        2,
        1,
    )
    assert pq.read_table(io.BytesIO(blob)).num_rows == 120


def test_json():
    row = next(csv.DictReader(open("sales.csv")))
    assert validate(json.dumps([row]).encode(), "a.json")[1]["valid"] == 1


@pytest.mark.parametrize("data", [b"[]", b"{}", b'[{"bad":1}]'])
def test_bad(data):
    with pytest.raises(ValueError):
        validate(data, "a.json")
