# CloudFront portfolio

[View the demo](https://d25wsfjm6sj6ic.cloudfront.net/)

Open `index.html` directly in a browser. The example reconstructs the accepted orders from the synthetic sample and recomputes the totals on each filter change. The SQL panel shows the equivalent query. The full application executes SQL in DuckDB.

Run `node portfolio/build.cjs` from the repository root to generate a CloudFront viewer-request function. The script checks the 10 KiB limit and writes `portfolio/function.js` locally. It does not modify AWS. The published function returns the page directly without forwarding requests to the private lakehouse.

To exercise the demo with Chrome installed, run these commands from the repository root.

```sh
npm install --prefix evidence --no-save playwright
node evidence/portfolio.cjs
```

The test checks the original and corrected totals, Pune filter, reset and mobile width. It refreshes the dashboard screenshot in the evidence folder.
