import Pool from 'pg-pool'
import Cursor from 'pg-cursor'

const pool = new Pool({
    host:     Deno.env.get('PG_HOST'),
    user:     Deno.env.get('PG_USER'),
    password: Deno.env.get('PG_PASSWORD'),
    database: Deno.env.get('PG_DATABASE'),
    max: 10,
})

const cursor = (sql: string, values: string[], config?: any) => {
    return new Cursor(sql, values, config)
}

class db {
    public client: any
    public cursor: any
    async init() {
        this.client = await pool.connect()
    }
    public async execute(sql: string, params: any[] = []) {
        return (await this.client.query(sql, params)).rows
    }
    public async release() {
        if (this.client) {
            await this.client.release(true)
        }
    }
    public async begin() {
        await this.client.query('BEGIN')
    }
    public async commit() {
        await this.client.query('COMMIT')
    }
    public async rollback() {
        await this.client.query('ROLLBACK')
    }
    public set_cursor(sql: string, values: string[], config?: any): void {
        this.cursor = new Cursor(sql, values, config)
    }
    public close_cursor(): void {
        this.cursor.close()
    }
    public async read_cursor(num: number) {
        const itr = await this.client.query(this.cursor)
        const result = itr.read(num)
        return result
    }
}

const getdb = async () => {
    const postgres = new db()
    await postgres.init()
    return postgres
}

export { getdb, pool, cursor }
