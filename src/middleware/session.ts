import { sessionMiddleware, Session, CookieStore } from 'hono-sessions'
import type { SessionDataTypes } from '@modules/types.ts'

const store = new CookieStore()

export const session = () => {
    return sessionMiddleware({
        store,
        encryptionKey: Deno.env.get('SESSION_SECRET_KEY'),
        expireAfterSeconds: 900,
        cookieOptions: {
            // Strict: クロスサイトリクエストでは一切クッキーを送信しない
            sameSite: 'Strict',
            path: '/',
            httpOnly: true,
            secure: Deno.env.get('NODE_ENV') === 'production',
        },
    })
}

export type SessionSettings = {
    session: Session<SessionDataTypes>,
    session_key_rotation: boolean
}
