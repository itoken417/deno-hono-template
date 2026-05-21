import { mkdir, writeFile, chmod } from 'node:fs/promises'
import * as os from 'node:os'
import { resolve, join, dirname } from 'node:path'
import * as readline from 'node:readline'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadSync } from 'jsr:@std/dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname  = dirname(__filename)
const appDir     = resolve(__dirname, '..')

loadSync({ envPath: join(appDir, '.env'), export: true })

const domain  = Deno.env.get('APP_DOMAIN')
const port    = Deno.env.get('APP_PORT') || '3000'
const appName = (Deno.env.get('APP_NAME') || 'app').toLowerCase().replace(/\s+/g, '-')
const runUser = os.userInfo().username
const denoBin = execSync('which deno').toString().trim()

if (!domain) {
    console.error('APP_DOMAIN が .env に設定されていません。')
    Deno.exit(1)
}

const rl  = readline.createInterface({ input: process.stdin, output: process.stdout })
const ask = (q) => new Promise(resolve => rl.question(q, resolve))

console.log('証明書取得のチャレンジタイプを選択してください:')
console.log('  1) DNS-01  （手動・DNSレコード設定が必要、自動更新不可）')
console.log('  2) HTTP-01 （ポート80が必要、自動更新可能）')

let answer = ''
while (!['1', '2'].includes(answer.trim())) {
    answer = await ask('選択 [1/2]: ')
}
rl.close()

const isDns = answer.trim() === '1'

const sslBlock = `
    ssl_certificate     /etc/letsencrypt/live/${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${domain}/privkey.pem;

    ssl_protocols             TLSv1.2 TLSv1.3;
    ssl_ciphers               ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_session_cache         shared:SSL:10m;
    ssl_session_timeout       1d;
    ssl_session_tickets       off;

    # HSTS (初回は短めに設定し、問題なければ max-age を伸ばす)
    add_header Strict-Transport-Security "max-age=86400" always;

    gzip         on;
    gzip_vary    on;
    gzip_proxied any;
    gzip_types   text/plain text/css text/javascript application/json application/javascript;

    # .env や .git などの隠しファイルへのアクセスを遮断
    location ~ /\\. {
        deny all;
    }

    location / {
        proxy_pass            http://localhost:${port};
        proxy_http_version    1.1;
        proxy_set_header      Host              $host;
        proxy_set_header      X-Real-IP         $remote_addr;
        proxy_set_header      X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header      X-Forwarded-Proto $scheme;
        proxy_set_header      Upgrade           $http_upgrade;
        proxy_set_header      Connection        'upgrade';
        proxy_read_timeout    60s;
        proxy_connect_timeout 10s;
        proxy_send_timeout    60s;
    }`

const nginxConf = isDns
    ? `server {
    listen 80;
    server_name ${domain};

    location ~ /\\. {
        deny all;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    server_name ${domain};
${sslBlock}
}
`
    : `server {
    listen 80;
    server_name ${domain};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot/;
    }

    location ~ /\\.(?!well-known) {
        deny all;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    server_name ${domain};
${sslBlock}
}
`

const serviceName = `${appName}.service`
const serviceConf = `[Unit]
Description=${Deno.env.get('APP_NAME') || appName}
After=network.target

[Service]
Type=simple
User=${runUser}
WorkingDirectory=${appDir}
ExecStart=${denoBin} run --allow-all src/index.tsx
Restart=on-failure
RestartSec=5s
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
`

const confSrcPath      = join(appDir, 'server/etc/nginx/conf.d', `${domain}.conf`)
const confDstPath      = `/etc/nginx/conf.d/${domain}.conf`
const serviceSrcPath   = join(appDir, 'server/etc/systemd/system', serviceName)
const logDir           = Deno.env.get('LOG_DIR') ? resolve(appDir, Deno.env.get('LOG_DIR')) : join(appDir, 'logs')
const logrotateConf    = `${logDir}/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
`
const logrotateSrcPath = join(appDir, 'server/etc/logrotate.d', appName)
const logrotateDstPath = `/etc/logrotate.d/${appName}`

const rootShDns = `#!/bin/bash
set -e

echo "certbot の指示に従い、DNS の TXT レコードを設定してください。"
certbot certonly --manual --preferred-challenges dns -d ${domain}

ln -sf ${confSrcPath} ${confDstPath}
chcon -t httpd_config_t "${confSrcPath}"
nginx -t && (systemctl reload nginx 2>/dev/null || systemctl start nginx)

if command -v getenforce &>/dev/null && [ "$(getenforce)" != "Disabled" ]; then
    semanage fcontext -a -t systemd_unit_file_t "${serviceSrcPath}" 2>/dev/null || semanage fcontext -m -t systemd_unit_file_t "${serviceSrcPath}"
    semanage fcontext -a -t bin_t "${denoBin}" 2>/dev/null || semanage fcontext -m -t bin_t "${denoBin}"
    restorecon -v "${serviceSrcPath}" "${denoBin}"
fi
systemctl link ${serviceSrcPath}
systemctl daemon-reload
systemctl start  ${serviceName}
systemctl enable ${serviceName}
systemctl status ${serviceName}

ln -sf ${logrotateSrcPath} ${logrotateDstPath}

echo ""
echo "完了！ https://${domain} でアクセスできます。"
echo ""
echo "※ DNS-01 チャレンジは自動更新できません。"
echo "   証明書の更新時は以下を実行してください:"
echo "   sudo bash ${appDir}/server/renew_cert.sh"
`

const renewCertSh = `#!/bin/bash
set -e

echo "証明書を手動更新します（DNS-01 チャレンジ）"
echo "certbot の指示に従い、DNS の TXT レコードを更新してください。"
certbot certonly --manual --preferred-challenges dns -d ${domain} --force-renewal
systemctl reload nginx
echo "更新完了！"
`

const rootShHttp = `#!/bin/bash
set -e

WEBROOT=/var/www/certbot

mkdir -p \\$WEBROOT/.well-known/acme-challenge
restorecon -Rv \\$WEBROOT 2>/dev/null || chcon -R -t httpd_sys_content_t \\$WEBROOT

cat > /etc/nginx/conf.d/certbot-tmp.conf <<'ENDCONF'
server {
    listen 80;
    server_name ${domain};
    location /.well-known/acme-challenge/ {
        root /var/www/certbot/;
    }
}
ENDCONF
nginx -t && (systemctl reload nginx 2>/dev/null || systemctl start nginx)

certbot certonly --webroot -w \\$WEBROOT -d ${domain}

rm /etc/nginx/conf.d/certbot-tmp.conf
ln -sf ${confSrcPath} ${confDstPath}
chcon -t httpd_config_t "${confSrcPath}"
nginx -t && systemctl reload nginx

if command -v getenforce &>/dev/null && [ "$(getenforce)" != "Disabled" ]; then
    semanage fcontext -a -t systemd_unit_file_t "${serviceSrcPath}" 2>/dev/null || semanage fcontext -m -t systemd_unit_file_t "${serviceSrcPath}"
    semanage fcontext -a -t bin_t "${denoBin}" 2>/dev/null || semanage fcontext -m -t bin_t "${denoBin}"
    restorecon -v "${serviceSrcPath}" "${denoBin}"
fi
systemctl link ${serviceSrcPath}
systemctl daemon-reload
systemctl start  ${serviceName}
systemctl enable ${serviceName}
systemctl status ${serviceName}

cat > /etc/systemd/system/certbot-renew.service <<'ENDSVC'
[Unit]
Description=certbot renew

[Service]
Type=oneshot
ExecStart=/usr/bin/certbot renew --quiet --deploy-hook "systemctl reload nginx"
ENDSVC

cat > /etc/systemd/system/certbot-renew.timer <<'ENDTMR'
[Unit]
Description=certbot renew timer

[Timer]
OnCalendar=*-*-* 03:00:00
RandomizedDelaySec=3600
Persistent=true

[Install]
WantedBy=timers.target
ENDTMR

systemctl daemon-reload
systemctl enable --now certbot-renew.timer

cp ${logrotateSrcPath} ${logrotateDstPath}

echo ""
echo "完了！ https://${domain} でアクセスできます。"
`

await mkdir(dirname(confSrcPath),      { recursive: true })
await mkdir(dirname(serviceSrcPath),   { recursive: true })
await mkdir(dirname(logrotateSrcPath), { recursive: true })
await writeFile(confSrcPath,      nginxConf,     'utf-8')
await writeFile(serviceSrcPath,   serviceConf,   'utf-8')
await writeFile(logrotateSrcPath, logrotateConf, 'utf-8')

const rootShPath = join(appDir, 'server/setup_root.sh')
await writeFile(rootShPath, isDns ? rootShDns : rootShHttp, 'utf-8')
await chmod(rootShPath, 0o755)

if (isDns) {
    const renewCertShPath = join(appDir, 'server/renew_cert.sh')
    await writeFile(renewCertShPath, renewCertSh, 'utf-8')
    await chmod(renewCertShPath, 0o755)
    console.log(`証明書更新スクリプト: ${renewCertShPath}`)
}

console.log(`nginx 設定ファイル  : ${confSrcPath}`)
console.log(`systemd サービス    : ${serviceSrcPath}`)
console.log(`logrotate 設定      : ${logrotateSrcPath}`)
console.log(`root 用スクリプト   : ${rootShPath}`)
console.log('')
console.log('以下を root で実行してください:')
console.log(`  sudo bash ${rootShPath}`)
