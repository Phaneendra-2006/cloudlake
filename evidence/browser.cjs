const { chromium } = require("playwright");
const crypto = require("node:crypto");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => console.log(e.message));
    const click = (text) =>
      page.getByText(text, { exact: true }).first().click();
    await page.goto("http://127.0.0.1:8228");
    await page.screenshot({ path: "evidence/signin.png" });
    await click("Create an account");
    await page.fill(
      "[name=name]",
      "review" + crypto.randomBytes(4).toString("hex"),
    );
    await page.fill("[name=password]", crypto.randomBytes(20).toString("hex"));
    await click("Create account");
    await click("Data & quality");
    await click("Load sample sales");
    await page.getByText("Sales by city").waitFor();
    await page.waitForTimeout(1800);
    await page.screenshot({ path: "evidence/overview.png", fullPage: true });
    await click("SQL workspace");
    await click("Run query");
    await page.locator("td").first().waitFor();
    await page.screenshot({ path: "evidence/query.png" });
    await click("Snapshots");
    await page.locator("td").first().waitFor();
    await click("Operations");
    await page.locator("td").filter({ hasText: "sales.csv" }).first().waitFor();
    console.log(
      "PASS browser onboarding, sample, dashboard, query, snapshots and operations",
    );
  } finally {
    await browser.close();
  }
})();
