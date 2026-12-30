const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const { resolve } = require('node:path')
const assert = require('node:assert/strict')

async function smokeTest() {
  const browser = await chromium.launch({channel: 'chrome'})
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}})
    await page.goto(pathToFileURL(resolve('portfolio/index.html')).href)
    const total = () => page.locator('#metrics strong').first().innerText()
    assert.equal(await total(), '₹2,53,055')
    await page.screenshot({path: 'evidence/portfolio.png', fullPage: true})
    await page.selectOption('#ver', '1')
    assert.equal(await total(), '₹2,53,805')
    await page.selectOption('#city', 'Pune')
    assert.match(await page.locator('#query').innerText(), /city = 'Pune'/)
    await page.click('#reset')
    assert.equal(await total(), '₹2,53,055')
    await page.setViewportSize({width: 390, height: 844})
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    console.log('PASS portfolio totals, filters, reset and mobile width')
  } finally {
    await browser.close()
  }
}
smokeTest().catch(error => {console.error(error); process.exitCode = 1})
