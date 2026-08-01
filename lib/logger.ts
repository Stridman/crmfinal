/**
 * Tiny structured logger.  In production this should be swapped for
 * pino, winston, or your platform's log drainer.  In dev it just writes
 * pretty lines to stdout/stderr.
 *
 * Usage:
 *   import { logger } from "@/lib/logger"
 *   logger.info({ requestId, leadId }, "webhook: lead created")
 *   logger.error({ err }, "something went wrong")
 */

type Level = "debug" | "info" | "warn" | "error"

interface LogContext {
  [key: string]: unknown
}

function emit(level: Level, ctx: LogContext, msg: string) {
  const line = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...ctx,
  }
  // Strip Error stacks to plain strings to keep the JSON readable
  for (const k of Object.keys(line)) {
    const v = (line as Record<string, unknown>)[k]
    if (v instanceof Error) {
      (line as Record<string, unknown>)[k] = { name: v.name, message: v.message, stack: v.stack }
    }
  }
  const text = JSON.stringify(line)
  if (level === "error" || level === "warn") {
    console.error(text)
  } else {
    console.log(text)
  }
}

export const logger = {
  debug: (ctx: LogContext, msg: string) => emit("debug", ctx, msg),
  info:  (ctx: LogContext, msg: string) => emit("info",  ctx, msg),
  warn:  (ctx: LogContext, msg: string) => emit("warn",  ctx, msg),
  error: (ctx: LogContext, msg: string) => emit("error", ctx, msg),
}
