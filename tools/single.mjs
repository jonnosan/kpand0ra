// dist/kpand0ra.html: the whole page as one file that opens from a disk. Its policy allows the two inlined pieces by
// their SHA-256 and nothing else.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const from = "dist/";
let h = readFileSync(`${from}index.html`, "utf8"), js = "", css = "";
h = h.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, "");
h = h.replace(/\s*<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g, (_, f) => ((css += readFileSync(from + f, "utf8")), ""));
h = h.replace(/\s*<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/g, (_, f) => ((js += readFileSync(from + f, "utf8")), ""));
js = js.replace(/\.\/(clips\/[a-z_]+\.m4a)/g, (_, f) => `data:audio/mp4;base64,${readFileSync(from + f).toString("base64")}`);
if (!js || !css) throw new Error("the page's script or style wasn't found");
js = js.replaceAll("</script", "<\\/script");
const sum = (s) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
const policy = `default-src 'none'; script-src ${sum(js)}; style-src ${sum(css)}; img-src data: blob:; media-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`;
h = h.replace('<meta charset="utf-8" />', () => `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
h = h.replace("</head>", () => `<style>${css}</style></head>`).replace("</body>", () => `<script type="module">${js}</script></body>`);
const licences = readFileSync(`${from}THIRD-PARTY.txt`, "utf8");
if (/-->|--!>/.test(licences)) throw new Error("the licences would end their own comment");
h = h.replace(/^<!doctype html>/i, (d) => `${d}\n<!--\n${licences}\n-->`);
if (!h.includes("Permission is hereby")) throw new Error("the licences are not in the file");
if (/(src|href)="\.\//.test(h.replace(js, "").replace(licences, ""))) throw new Error("something is still outside the file");
writeFileSync("dist/kpand0ra.html", h);
console.log(`dist/kpand0ra.html, ${Math.round(h.length / 1024)} KB, beside ${readdirSync("dist").join(", ")}`);
