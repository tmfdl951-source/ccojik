/* 폰으로 열어 보려고 띄우는 작은 정적 서버.
     node toast/tools/serve.js            (저장소 뿌리를 8777 로)
     node toast/tools/serve.js . 8080     (이 폴더만 8080 으로)
   저장소 뿌리를 기본으로 삼는 까닭은 ../analytics.js 때문이다 —
   게임 폴더만 띄우면 그 한 줄이 404 가 되어 집계가 빠진 채 보게 된다. */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const PORT = Number(process.argv[3] || 8777);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".json": "application/json",
};

http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split("?")[0].split("#")[0]);
  if (u.endsWith("/")) u += "index.html";
  const f = path.resolve(path.join(ROOT, u));
  if (f !== ROOT && !f.startsWith(ROOT + path.sep)) {
    res.writeHead(403); res.end("out of root"); return;
  }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(d);
  });
}).listen(PORT, () => {
  console.log("http://127.0.0.1:" + PORT + "/toast/");
  console.log("뿌리: " + ROOT);
});
