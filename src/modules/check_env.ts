import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadSync } from 'jsr:@std/dotenv'
import { decryptEnv } from './env_crypto.ts'

const cwd = Deno.cwd()

// APP_ENV_KEY を先に読み込む
const envKeyPath = resolve(cwd, '.env.key')
if (existsSync(envKeyPath)) {
    loadSync({ envPath: envKeyPath, export: true })
}

const envPath = resolve(cwd, '.env')
if (!existsSync(envPath)) {
    console.error('.env ファイルが見つかりません。setup スクリプトを実行してください。')
    Deno.exit(1)
}
loadSync({ envPath, export: true })

// enc: プレフィックスの値を復号
decryptEnv()
