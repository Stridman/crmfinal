/**
 * GET/POST /api/cron/daily-tasks
 *
 * Daily automation entry point.  Designed to be hit by Vercel Cron on
 * a 24-hour schedule:
 *
 *   vercel.json:
 *   {
 *     "crons": [{ "path": "/api/cron/daily-tasks", "schedule": "0 6 * * *" }]
 *   }
 *
 * Auth: a shared `CRON_SECRET` Bearer token in the Authorization header.
 */

import { NextRequest, NextResponse } from "next/server"
import { runDailyAutomation } from "@/lib/automation/daily-tasks"
import { logger } from "@/lib/logger"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // seconds

function authorised(req: NextRequest) {
  const expected = process.env.CRON_SECRET
  if (!expected) {
    // If no secret is configured we still allow the call in dev so the
    // endpoint can be hit manually with curl.  Set CRON_SECRET in prod.
    logger.warn("automation: CRON_SECRET not set — allowing request anyway")
    return true
  }
  const auth = req.headers.get("authorization") ?? ""
  return auth === `Bearer ${expected}`
}

async function run() {
  const startedAt = Date.now()
  try {
    const report = await runDailyAutomation()
    logger.info(
      {
        elapsedMs: Date.now() - startedAt,
        viewingReminders: report.viewingReminders,
        ficaFollowUps: report.ficaFollowUps,
        summaryEmailsSent: report.summaryEmailsSent,
        errors: report.errors.length,
      },
      "automation: daily run complete",
    )
    return NextResponse.json({ ok: true, report }, { status: 200 })
  } catch (e) {
    logger.error({ err: e }, "automation: daily run failed")
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    )
  }
}

export async function GET(req: NextRequest) {
  if (!authorised(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorised" }, { status: 401 })
  }
  return run()
}

export async function POST(req: NextRequest) {
  if (!authorised(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorised" }, { status: 401 })
  }
  return run()
}
