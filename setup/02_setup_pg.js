import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSync } from 'jsr:@std/dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname  = dirname(__filename)
const appDir     = resolve(__dirname, '..')

loadSync({ envPath: resolve(appDir, '.env'), export: true });

(async () => {
    console.log('=== PG setup ===')
    console.log('このスクリプトは、.env の設定をもとに PostgreSQL の初期セットアップを行います。')
    console.log('データベースが存在しない場合は作成し、sql/schema.sql を適用します。')
    console.log('')

    const pgHost     = Deno.env.get('PG_HOST')
    const pgUser     = Deno.env.get('PG_USER')
    const pgDatabase = Deno.env.get('PG_DATABASE')
    const pgPort     = Deno.env.get('PG_PORT') || '5432'
    const pgPassword = Deno.env.get('PG_PASSWORD')

    const envVars = { ...Deno.env.toObject() }
    if (pgPassword) {
        envVars.PGPASSWORD = pgPassword
    }

    const pgPortOption = pgPort ? `-p ${pgPort}` : ''

    console.log('データベースが存在しているか確認。')
    const checkDbExists = `psql -h ${pgHost} ${pgPortOption} -U ${pgUser} -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = '${pgDatabase}';"`
    const dbExists = execSync(checkDbExists, { env: envVars, encoding: 'utf-8' }).trim()

    if (dbExists !== '1') {
        console.log(`データベース '${pgDatabase}' が見つからないので作成...`)
        execSync(`createdb -h ${pgHost} ${pgPortOption} -U ${pgUser} ${pgDatabase}`, {
            stdio: 'inherit',
            env:   envVars,
        })
        console.log(`Database '${pgDatabase}' created successfully.`)
    } else {
        console.log(`Database '${pgDatabase}' already exists. Skipping creation.`)
    }

    const schemaPath = resolve(__dirname, '../sql/schema.sql')
    if (!existsSync(schemaPath)) {
        console.error('sql/schema.sql が見つかりません')
        Deno.exit(1)
    }

    try {
        console.log('スキーマの流し込み...')
        execSync(`psql -v ON_ERROR_STOP=1 -h ${pgHost} ${pgPortOption} -U ${pgUser} -d ${pgDatabase} -f ${schemaPath}`, {
            stdio: 'inherit',
            env:   envVars,
        })
        console.log('Database setup completed successfully!')
    } catch (err) {
        console.error('Failed to apply database setup:', err.message)
        Deno.exit(1)
    }
})()
