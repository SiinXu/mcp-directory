import fs from "fs";import crypto from "crypto";
fs.mkdirSync("public/assets",{recursive:true});
const css=fs.readFileSync("web/app.css","utf8"),js=fs.readFileSync("web/app.js","utf8");
const v=crypto.createHash("sha1").update(css+js).digest("hex").slice(0,10);
fs.writeFileSync("public/assets/app.css",css);fs.writeFileSync("public/assets/app.js",js);
const r=fs.readFileSync("src/render.js","utf8").replace(/const ASSET_V = "[^"]*";/,`const ASSET_V = "${v}";`);fs.writeFileSync("src/render.js",r);
console.log("assets",v);
