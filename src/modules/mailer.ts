import nodemailer from 'nodemailer'

const isConfigured = !!(
    Deno.env.get('SMTP_HOST') &&
    Deno.env.get('SMTP_USER') &&
    Deno.env.get('SMTP_PASSWORD')
)

const transporter = isConfigured
    ? nodemailer.createTransport({
        host:   Deno.env.get('SMTP_HOST'),
        port:   Number(Deno.env.get('SMTP_PORT') ?? 587),
        secure: Deno.env.get('SMTP_SECURE') === 'true',
        auth: {
            user: Deno.env.get('SMTP_USER'),
            pass: Deno.env.get('SMTP_PASSWORD'),
        },
    })
    : null

export async function sendMail(to: string, subject: string, body: string, replyTo?: string): Promise<void> {
    const from = Deno.env.get('SYSTEM_MAIL')
    if (!from) return

    if (!isConfigured || !transporter) {
        console.log(`[sendMail] to=${to} replyTo=${replyTo ?? '-'} subject=${subject}\n${body}`)
        return
    }
    await transporter.sendMail({ from, to, subject, text: body, ...(replyTo && { replyTo }) })
}

export async function sendErrorMail(subject: string, body: string): Promise<void> {
    if (!isConfigured || !transporter || Deno.env.get('NODE_ENV') !== 'production') return

    const to   = Deno.env.get('ERROR_TO')
    const from = Deno.env.get('SYSTEM_MAIL')
    if (!to || !from) return

    await transporter.sendMail({ from, to, subject, text: body })
}
