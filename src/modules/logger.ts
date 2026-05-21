import pino from 'pino'

const logDir = Deno.env.get('LOG_DIR') ?? 'logs'
try {
    Deno.mkdirSync(logDir, { recursive: true })
} catch (_) { /* already exists */ }

const baseOptions: pino.LoggerOptions = {
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
        level: (label) => ({ level: label }),
    },
}

export const accessLogger = pino(
    { ...baseOptions, level: 'info' },
    pino.destination({ dest: `${logDir}/access.log`, append: true, sync: false })
)

export const errorLogger = pino(
    { ...baseOptions, level: 'error' },
    pino.destination({ dest: `${logDir}/error.log`, append: true, sync: false })
)
