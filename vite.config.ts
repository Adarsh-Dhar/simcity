import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import path from "node:path"
import { pathToFileURL } from "node:url"

export default defineConfig({
  server: {
    allowedHosts: [".vercel.run", "run-simcity-webapp-locally-6c8c20c1eea0571d.v0.build"],
  },
  plugins: [
    react(),
    {
      name: "dev-index-redirect",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === "/") {
            req.url = "/src/client/index.html"
          }
          next()
        })
      },
    },
    {
      name: "dev-api",
      configureServer(server) {
        let appPromise: Promise<{ fetch: (req: Request) => Promise<Response> | Response }> | undefined
        const loadApp = () => {
          appPromise ??= import(pathToFileURL(path.resolve(__dirname, "dist/server-dev/dev.js")).href).then(
            (m) => m.default as { fetch: (req: Request) => Promise<Response> | Response },
          )
          return appPromise
        }
        server.middlewares.use(async (req, res, next) => {
          const url = req.url ?? ""
          if (!url.startsWith("/api/") && !url.startsWith("/internal/")) return next()
          try {
            const app = await loadApp()
            const chunks: Buffer[] = []
            for await (const chunk of req) chunks.push(chunk as Buffer)
            const hasBody = req.method !== "GET" && req.method !== "HEAD" && chunks.length > 0
            const request = new Request(`http://${req.headers.host ?? "localhost"}${url}`, {
              method: req.method,
              headers: req.headers as HeadersInit,
              body: hasBody ? Buffer.concat(chunks) : undefined,
            })
            const response = await app.fetch(request)
            res.statusCode = response.status
            response.headers.forEach((value, key) => res.setHeader(key, value))
            res.end(Buffer.from(await response.arrayBuffer()))
          } catch (err) {
            res.statusCode = 500
            res.end(String(err))
          }
        })
      },
    },
  ],
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
  build: {
    outDir: "dist/client",
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, "src/client/index.html"),
        splash: path.resolve(__dirname, "src/client/splash.html"),
      },
    },
  },
})
