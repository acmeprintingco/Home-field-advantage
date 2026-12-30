// Serves the site on this computer the way Vercel does. Usage:
//   SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... node tests/serve.js
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const { rewrites } = require("../vercel.json");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };

module.exports = http.createServer((req, res) => {
  let p = new URL(req.url, "http://x").pathname;
  if (p === "/api/config") {
    res.status = c => { res.statusCode = c; return res; };
    res.json = o => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
    return require("../api/config.js")(req, res);
  }
  const isFile = f => types[path.extname(f)] && fs.existsSync(path.join(root, f));
  if (!isFile(p)) p = rewrites.find(r => new RegExp(`^${r.source}$`).test(p)).destination;
  res.setHeader("Content-Type", types[path.extname(p)]);
  fs.createReadStream(path.join(root, p)).pipe(res);
});
if (require.main === module) module.exports.listen(3000, "127.0.0.1", () => console.log("http://127.0.0.1:3000/signin"));
