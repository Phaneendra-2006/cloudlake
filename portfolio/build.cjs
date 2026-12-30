// Emit the viewer-request function. No credentials or backend connection required.
const fs = require("node:fs")
const path = require("node:path")
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8")
const handler = `function handler(event){return {statusCode:200,headers:{'content-type':{value:'text/html; charset=utf-8'},'cache-control':{value:'public, max-age=60'}},body:${JSON.stringify(html)}};}`
if (Buffer.byteLength(handler) > 10240) throw Error("Function exceeds 10 KiB")
fs.writeFileSync(path.join(__dirname,"function.js"),handler)
