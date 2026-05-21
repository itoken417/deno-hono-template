import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import { getdb } from '@modules/postgres.ts'

export const auth = createMiddleware(async (c, next) => {
    const session = c.get('session')
    const id = session.get('login')
    let member
    if (id) {
        const sql = `SELECT id, login_id, create_time, update_time FROM member
            WHERE id = $1
            LIMIT 1;
        `
        const mydb = await getdb()
        await mydb.set_cursor(sql, [String(id)])
        const result = await mydb.read_cursor(1)
        mydb.close_cursor()
        mydb.release()
        member = result[0]
    }
    if (member) {
        c.set('member', member)
    } else {
        const res = c.redirect('/auth', 302)
        const excpt = new HTTPException(302, { res })
        throw excpt
    }
    await next()
})
