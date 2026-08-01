"use client"

import { useState, useTransition } from "react"
import { Mail, MessageSquare, ShieldCheck, ShieldOff, Smartphone, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { updatePopiaPreferences } from "@/lib/compliance/actions"
import { formatDate } from "@/lib/utils"

interface PreferencesFormProps {
  agencyId: string
  leadId: string
  initial: { whatsapp: boolean; email: boolean; sms: boolean }
  initialUpdatedAt: string | null
  generalStatus: string
}

const channels = [
  {
    key: "whatsapp" as const,
    label: "WhatsApp",
    description: "Property alerts, viewing confirmations and quick follow-ups.",
    icon: MessageSquare,
  },
  {
    key: "email" as const,
    label: "Email",
    description: "Newsletters, monthly market reports, listing updates.",
    icon: Mail,
  },
  {
    key: "sms" as const,
    label: "SMS",
    description: "Time-sensitive alerts only. No marketing via SMS.",
    icon: Smartphone,
  },
]

export function PreferencesForm({
  agencyId,
  leadId,
  initial,
  initialUpdatedAt,
  generalStatus,
}: PreferencesFormProps) {
  const [prefs, setPrefs] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const [savedAt, setSavedAt] = useState<string | null>(initialUpdatedAt)
  const [error, setError] = useState<string | null>(null)
  const [withdrawAll, setWithdrawAll] = useState(false)

  function setPref(key: "whatsapp" | "email" | "sms", value: boolean) {
    setError(null)
    setPrefs((p) => ({ ...p, [key]: value }))
    startTransition(async () => {
      const next = { ...prefs, [key]: value }
      const result = await updatePopiaPreferences({
        agencyId,
        leadId,
        whatsapp: next.whatsapp,
        email: next.email,
        sms: next.sms,
      })
      if (!result.ok) {
        setError(result.error)
        setPrefs((p) => ({ ...p, [key]: !value })) // rollback
        return
      }
      setSavedAt(new Date().toISOString())
    })
  }

  function onWithdrawAll() {
    if (
      !confirm(
        "Withdraw ALL marketing consent? We will stop contacting you on every channel until you opt back in.",
      )
    )
      return
    setError(null)
    setPrefs({ whatsapp: false, email: false, sms: false })
    setWithdrawAll(true)
    startTransition(async () => {
      const result = await updatePopiaPreferences({
        agencyId,
        leadId,
        whatsapp: false,
        email: false,
        sms: false,
        withdrawAll: true,
      })
      if (!result.ok) {
        setError(result.error)
        setPrefs(initial)
        return
      }
      setSavedAt(new Date().toISOString())
      setWithdrawAll(false)
    })
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {savedAt && !isPending && !error && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          <span>Saved at {formatDate(savedAt)}.</span>
        </div>
      )}

      <div className="space-y-3">
        {channels.map((c) => {
          const Icon = c.icon
          const on = prefs[c.key]
          return (
            <div
              key={c.key}
              className="flex items-center justify-between gap-4 rounded-md border p-3"
            >
              <div className="flex items-start gap-3">
                <Icon className="mt-0.5 h-5 w-5 text-sky-600" />
                <div>
                  <p className="text-sm font-medium">{c.label}</p>
                  <p className="text-xs text-muted-foreground">{c.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {on ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                    <ShieldCheck className="h-3 w-3" /> Opted in
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
                    <ShieldOff className="h-3 w-3" /> Opted out
                  </span>
                )}
                <Switch
                  checked={on}
                  disabled={isPending}
                  onCheckedChange={(v) => setPref(c.key, v)}
                  aria-label={`Toggle ${c.label} consent`}
                />
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex items-center justify-between rounded-md bg-slate-50 p-3 text-xs text-muted-foreground">
        <span>
          General POPIA consent:{" "}
          <span className="font-medium capitalize">
            {generalStatus.replace("_", " ")}
          </span>
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onWithdrawAll}
          disabled={isPending}
        >
          Withdraw all consent
        </Button>
      </div>
    </div>
  )
}
