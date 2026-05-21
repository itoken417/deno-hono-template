import '@modules/check_env.ts'
import { Hono } from 'hono'
import type { SessionSettings } from '@middleware/session.ts'
import { security } from '@middleware/security.ts'
import { middlewares } from '@middleware'
import { routes } from '@routes'
import { errorHandlers } from '@modules/exception.ts'

const app = new Hono<{
    Variables: SessionSettings
}>()

security(app)
middlewares(app)

routes(app)

errorHandlers(app)

const port = Number(Deno.env.get('APP_PORT')) || 3000
console.log(`Server is running on http://localhost:${port}`)

Deno.serve({ port }, (req) => app.fetch(req))
