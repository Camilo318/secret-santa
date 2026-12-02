import { serve } from "@hono/node-server"
import { serveStatic } from "@hono/node-server/serve-static"
import { Hono } from "hono"
import { createApp } from "./app"
import { loadConfig } from "./config"
import { createDb } from "./db"
import { createMailer } from "./mail/mailer"

const config = loadConfig()
const production = process.env.NODE_ENV === "production"

const app = new Hono().route(
  "/",
  createApp({
    db: createDb(config.databaseFile),
    mailer: createMailer(config),
    config,
  }),
)

// In production the API also serves the built SPA; in development Vite does.
if (production) {
  app.use("/*", serveStatic({ root: "./dist" }))
  app.get("*", async (c, next) =>
    c.req.path.startsWith("/api/") ? c.notFound() : serveStatic({ path: "./dist/index.html" })(c, next),
  )
}

const port = Number(process.env.PORT ?? 8787)

// Fly's proxy reaches the app on 0.0.0.0; locally Vite proxies to localhost.
serve({ fetch: app.fetch, port, hostname: production ? "0.0.0.0" : undefined }, (info) => {
  console.log(`API escuchando en http://localhost:${info.port}`)
})
