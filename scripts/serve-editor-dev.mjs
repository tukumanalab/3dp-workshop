// 開発用: エディタの static export を配信する小さな静的サーバ。
// 使い方: node scripts/serve-editor-dev.mjs [exportDir] [port]
//   既定 exportDir: ../tukumana-layerling-workshop-mode/apps/web/.next-export, port: 3020
// 別ターミナルで EDITOR_DEV_URL=http://localhost:3020 npm run dev を起動する。
// SolidCraft の web 版（scripts/fetch-solidcraft.sh で取得）を配信するときは SERVE_PREFIX=/3dp/solidcraft を付ける:
//   SERVE_PREFIX=/3dp/solidcraft node scripts/serve-editor-dev.mjs .solidcraft-web 3021
// export は basePath=/3dp/editor でビルドされているため、
// そのプレフィックス付き/なしの両方のパスを export ディレクトリ直下にマップする。
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const DEFAULT_EXPORT_DIR = "../tukumana-layerling-workshop-mode/apps/web/.next-export";

// git worktree（.claude/worktrees/<名前>）から起動すると、相対パスの先に export が無い。
// そのときは元の checkout の隣を見る。
function defaultRoot() {
  const fromCwd = path.resolve(DEFAULT_EXPORT_DIR);
  if (fs.existsSync(fromCwd)) return fromCwd;
  try {
    const gitDir = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" }).trim();
    return path.resolve(path.dirname(gitDir), DEFAULT_EXPORT_DIR);
  } catch {
    return fromCwd;
  }
}

const root = process.argv[2] ? path.resolve(process.argv[2]) : defaultRoot();
const port = Number(process.argv[3] ?? 3020);
const PREFIX = (process.env.SERVE_PREFIX || "/3dp/editor").replace(/\/+$/, "");
// SERVE_PREFIX を指定したときはプレフィックス配下だけを配信する。SolidCraft は Service Worker を
// 開いた場所のスコープで登録するため、/ でも開けると / 全体を握る Service Worker ができてしまう。
const STRICT = !!process.env.SERVE_PREFIX;

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".lyl": "application/zip",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".webmanifest": "application/manifest+json",
};

function resolveFile(urlPath) {
  let p = decodeURIComponent(urlPath);
  if (p === PREFIX || p.startsWith(PREFIX + "/")) p = p.slice(PREFIX.length) || "/";
  else if (STRICT) return null;
  const abs = path.join(root, path.normalize(p));
  if (!abs.startsWith(root)) return null;
  const candidates = [abs, abs + ".html", path.join(abs, "index.html")];
  for (const c of candidates) {
    try {
      if (fs.statSync(c).isFile()) return c;
    } catch {}
  }
  return null;
}

http
  .createServer((req, res) => {
    const file = resolveFile(new URL(req.url, "http://x").pathname);
    if (!file) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, () => console.log(`editor export: ${root} -> http://localhost:${port}`));
