// Exercise the shared synthetic dataset with a disposable read-only QA user.
const {chromium}=require("playwright")
const {randomBytes}=require("node:crypto")
const {execFileSync}=require("node:child_process")
const name="verify_"+randomBytes(6).toString("hex")
const password=randomBytes(24).toString("hex")
function fixture(action){
  execFileSync("docker",["exec","-i","cloudlake-s3-api-1","python","-c",`
from db import Session,User,Dataset
from argon2 import PasswordHasher
import sys,json
name,pw,action=json.load(sys.stdin)
with Session() as db:
    assert name.startswith("verify_")
    if action=="add":
        assert db.get(Dataset,2).source=="sample"
        assert db.get(User,2)
        db.add(User(name=name,password=PasswordHasher().hash(pw),role="viewer"))
    else:
        u=db.query(User).filter_by(name=name,role="viewer").one()
        assert PasswordHasher().verify(u.password,pw)
        db.delete(u)
    db.commit()
`],{input:JSON.stringify([name,password,action])})
}
;(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true})
  try{
    fixture("add")
    const page=await browser.newPage({viewport:{width:1440,height:1000}})
    page.setDefaultTimeout(65000)
    const errors=[]
    page.on("pageerror",e=>errors.push(e.message))
    page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+r.url())})
    await page.goto("http://127.0.0.1:8229")
    await page.fill("[name=name]",name)
    await page.fill("[name=password]",password)
    await page.getByRole("button",{name:"Sign in",exact:true}).click()
    await page.getByLabel("Dataset",{exact:true}).selectOption("2")
    await page.getByText("Amazon S3 · us-east-1").waitFor()
    await page.getByText("₹2,53,055",{exact:true}).waitFor()
    await page.screenshot({path:"evidence/aws-overview.png",fullPage:true})
    await page.getByText("SQL workspace",{exact:true}).click()
    await page.locator("textarea").fill("SELECT COUNT(*) AS accepted_orders FROM orders")
    await page.getByText("Run query",{exact:true}).click()
    await page.locator("td").getByText("120",{exact:true}).waitFor()
    await page.getByText("Snapshots",{exact:true}).click()
    await page.locator("td").filter({hasText:"4441413633746573235"}).first().waitFor()
    if(errors.length)throw Error(errors.join(", "))
    console.log("PASS login, Amazon S3 region, paid total, SQL count, snapshot")
  } finally {
    await browser.close()
    fixture("remove")
  }
})()
