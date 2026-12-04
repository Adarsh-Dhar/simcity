#!/usr/bin/env node
// Static + API server for Playwright e2e. Serves dist/client and forwards
// /api and /internal to the bundled e2e server entry (dist/server-e2e/e2e.js).
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = process.cwd()
const port = Number(process.env.E2E_PORT || "3100")
const clientDir = path.join(root, "dist", "client")
const serverEntry = path.join(root, "dist", "server-e2e", "e2e.js")

const app = (await import(pathToFileURL(serverEntry).href)).default

const MIME = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2",
  ".ico": "image/x-icon", ".glb": "model/gltf-binary", ".wasm": "application/wasm",
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`)
  const pathname = decodeURIComponent(url.pathname)
  try {
    if (pathname.startsWith("/api/") || pathname.startsWith("/internal/")) {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const request = new Request(`http://127.0.0.1:${port}${pathname}${url.search}`, {
        method: req.method,
        headers: req.headers,
        body: req.method !== "GET" && req.method !== "HEAD" && chunks.length ? Buffer.concat(chunks) : undefined,
      })
      const response = await app.fetch(request)
      res.statusCode = response.status
      response.headers.forEach((v, k) => res.setHeader(k, v))
      res.end(Buffer.from(await response.arrayBuffer()))
      return
    }
    let file = path.join(clientDir, pathname)
    if (!file.startsWith(clientDir)) { res.statusCode = 403; res.end(); return }
    let body
    try { body = await readFile(file) } catch {
      // Vite preserves the src/client directory structure in dist/client.
      body = await readFile(path.join(clientDir, "src", "client", "index.html"))
    }
    const ext = path.extname(file) || ".html"
    res.setHeader("content-type", MIME[ext] ?? "application/octet-stream")
    res.end(body)
  } catch (e) {
    res.statusCode = 500
    res.end(String(e))
  }
}).listen(port, "127.0.0.1", () => console.log(`[e2e] serving on http://127.0.0.1:${port}`))
