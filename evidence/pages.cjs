const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    p.setDefaultTimeout(12000);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const see = (text) => p.getByText(text, { exact: true }).first().waitFor();
    p.on("dialog", (d) => d.accept());
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto(
      process.argv[2] || "https://phaneendra-2006.github.io/cloudlake/",
    );
    await see("₹2,53,055");
    await p.screenshot({ path: "evidence/workspace.png" });
    await click("SQL workspace");
    await click("Run query");
    await see("Pune");
    await click("Snapshots");
    await p.fill("[name=order_id]", "ORD-1001");
    await p.fill("[name=amount]", "999");
    await click("Review change");
    await p.getByRole("cell", { name: "v2", exact: true }).waitFor();
    await click("Overview");
    await see("₹2,53,805");
    await p.getByLabel("Version").selectOption("v1");
    await see("₹2,53,055");
    await click("Operations");
    await see("Pipeline runs · UTC");
    await click("Access");
    await p.getByText(/Analyst/).locator("select").selectOption("editor");
    await click("Data & quality");
    await p.setInputFiles("input[type=file]", "backend/sales.csv");
    await see("120 valid of 124 rows");
    await click("New dataset");
    await see("₹2,53,055");
    console.log(
      "PASS six screens, SQL, correction, version selection and CSV import",
    );
  } finally {
    await browser.close();
  }
})();


