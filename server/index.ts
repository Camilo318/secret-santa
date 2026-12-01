import { serve } from "@hono/node-server"
import { createApp } from "./app"
import { loadConfig } from "./config"
import { createDb } from "./db"
import { createMailer } from "./mail/mailer"

const config = loadConfig()
const app = createApp({
  db: createDb(config.databaseFile),
  mailer: createMailer(config),
  config,
})

const port = Number(process.env.PORT ?? 8787)

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API escuchando en http://localhost:${info.port}`)
})
