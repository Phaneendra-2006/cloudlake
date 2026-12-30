## Five-minute evaluation

1. Show the sample badge and explain the accounting rule. The amount is the whole order in INR. Only Paid contributes to revenue. Quantity is not a multiplier. The sample has 124 input records, 120 valid, 2 invalid, 2 duplicates and 1 missing required cell. Missing cells overlap the invalid count. Expect ₹253,055.
2. In SQL workspace run the initial grouped query. Then run `SELECT order_id, amount FROM orders WHERE order_id = 'ORD-1001'`. Expect 249.
3. In Snapshots, enter ORD-1001 and 999. Confirm the update. Rerun the query on Latest, then choose the earliest snapshot and rerun. Expect 999 and 249 respectively. Returning to Latest and leaving the amount blank offers a confirmed delete. Never demonstrate changes on private production data.
4. Download the template. Under Data & quality, upload it as a **new dataset**. Preview accepted orders. Choose New dataset and wait for completion. Upload [the next batch](../backend/evolution.json) into this upload using Replace dataset. This is full replacement with a new optional text field. Query `SELECT channel FROM orders` on Latest. Earlier snapshots retain the original records. The built-in sample cannot be replaced through uploads.
5. Demonstrate failure handling on a disposable upload. Turn off **Allow new text columns** on the original nine-column upload and try the extra-column batch. Operations records a failure. The previous snapshot remains readable. Turn the option on and retry the latest failed job. Sharing grants all accounts read access, including history.


## Eight stages and acceptance gates

| Stage | Deliverable and dependency | Review |
|---|---|---|
| 1 · Frame | Analyst reproducibility and operator recovery | Exact paid total, zero rejected rows published, prior versions readable |
| 2 · Evidence | Synthetic data with known defects | Approve input fields, privacy and duplicate policy |
| 3 · Baseline | Validate CSV or JSON and round-trip Parquet | Match expected row counts |
| 4 · Design | MySQL model and storage boundary | Review roles, replacement semantics and failure points |
| 5 · Advanced | Commit validated rows and read versioned data | Demonstrate edits, evolution and time travel |
| 6 · Challenge | Compare totals, timing and failed replacement | Require identical sums and preserved good data |
| 7 · Operate | Compose health, logs, alert check and recovery instructions | Rehearse restore before hosting |
| 8 · Package | Demo, screenshots, metrics and limitations | Reproduce from a clean checkout and record feedback |
