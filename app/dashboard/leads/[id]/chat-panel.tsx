"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, MessageCircle, Send, Sparkles, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { formatDate } from "@/lib/utils"
import { sendMessageAction, type SendMessageInput } from "@/lib/messaging/actions"

export interface ChatMessage {
  id: string
  channel: string
  direction: "inbound" | "outbound" | "internal"
  subject: string | null
  body: string | null
  created_at: string
  metadata: { template?: string; kind?: string } | null
}

interface PropertyOption {
  id: string
  title: string
}

interface ChatPanelProps {
  agencyId: string
  leadId: string
  initialMessages: ChatMessage[]
  properties: PropertyOption[]
}

const TEMPLATES: Array<{
  value: SendMessageInput["template"]
  label: string
  needsProperty?: boolean
  needsViewing?: boolean
}> = [
  { value: "portal_response", label: "Portal response (initial reply)" },
  { value: "viewing_reminder", label: "Viewing reminder", needsViewing: true },
  { value: "property_match", label: "Property match", needsProperty: true },
  { value: "custom", label: "Custom message" },
]

export function ChatPanel({
  agencyId,
  leadId,
  initialMessages,
  properties,
}: ChatPanelProps) {
  const router = useRouter()
  const [template, setTemplate] = useState<SendMessageInput["template"]>(
    "portal_response",
  )
  const [propertyId, setPropertyId] = useState<string>(properties[0]?.id ?? "")
  const [viewingWhen, setViewingWhen] = useState<string>("")
  const [viewingWhere, setViewingWhere] = useState<string>("On-site at the property")
  const [customMessage, setCustomMessage] = useState<string>("")
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const meta = TEMPLATES.find((t) => t.value === template)

  function onSend() {
    setError(null)
    if (meta?.needsProperty && !propertyId) {
      setError("Please pick a property first.")
      return
    }
    if (meta?.needsViewing && !viewingWhen) {
      setError("Please pick a viewing date / time.")
      return
    }
    if (template === "custom" && !customMessage.trim()) {
      setError("Type a message first.")
      return
    }

    startTransition(async () => {
      const result = await sendMessageAction({
        agencyId,
        leadId,
        template,
        propertyId: meta?.needsProperty ? propertyId || undefined : undefined,
        customMessage: template === "custom" ? customMessage : undefined,
        viewing:
          meta?.needsViewing
            ? { when: viewingWhen, where: viewingWhere }
            : undefined,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setCustomMessage("")
      router.refresh()
    })
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-sky-600" />
          <CardTitle className="text-base">Chat & message history</CardTitle>
        </div>
        <CardDescription>
          Every WhatsApp / email / call appears below. Use a template to send
          a pre-formatted reply, or type a custom message.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* History */}
        <div className="max-h-80 space-y-2 overflow-y-auto rounded-md border bg-slate-50 p-3">
          {initialMessages.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No messages yet. Send the first one below.
            </p>
          ) : (
            initialMessages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))
          )}
        </div>

        {/* Composer */}
        <div className="space-y-3 rounded-md border p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Template</label>
              <Select
                value={template}
                onValueChange={(v) => setTemplate(v as SendMessageInput["template"])}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TEMPLATES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {meta?.needsProperty && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Property</label>
                <Select value={propertyId} onValueChange={setPropertyId}>
                  <SelectTrigger><SelectValue placeholder="Pick a property" /></SelectTrigger>
                  <SelectContent>
                    {properties.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {meta?.needsViewing && (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Viewing date / time
                  </label>
                  <input
                    type="datetime-local"
                    value={viewingWhen}
                    onChange={(e) => setViewingWhen(e.target.value)}
                    className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Where</label>
                  <input
                    value={viewingWhere}
                    onChange={(e) => setViewingWhere(e.target.value)}
                    className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}
          </div>

          {template === "custom" && (
            <Textarea
              rows={3}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="Type a custom WhatsApp message…"
            />
          )}

          {error && (
            <p className="text-xs text-destructive">{error}</p>
          )}

          <div className="flex justify-end">
            <Button onClick={onSend} disabled={isPending}>
              {isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Send
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const outbound = message.direction === "outbound"
  const isAi = (message.metadata?.kind ?? "") === "ai_draft"
  return (
    <div className={"flex " + (outbound ? "justify-end" : "justify-start")}>
      <div
        className={
          "max-w-[80%] rounded-lg px-3 py-2 text-xs shadow-sm " +
          (outbound
            ? isAi
              ? "bg-indigo-50 text-indigo-900 border border-indigo-200"
              : "bg-emerald-50 text-emerald-900 border border-emerald-200"
            : "bg-white text-slate-900 border border-slate-200")
        }
      >
        <div className="mb-1 flex items-center gap-2 text-[10px] text-muted-foreground">
          {isAi ? (
            <Sparkles className="h-3 w-3 text-indigo-600" />
          ) : outbound ? (
            <Send className="h-3 w-3 text-emerald-600" />
          ) : (
            <User className="h-3 w-3 text-slate-500" />
          )}
          <span className="uppercase tracking-wide">{message.channel}</span>
          {isAi && <Badge variant="secondary" className="text-[9px]">AI</Badge>}
          {message.metadata?.template && (
            <Badge variant="outline" className="text-[9px]">{message.metadata.template}</Badge>
          )}
          <span className="ml-auto">{formatDate(message.created_at)}</span>
        </div>
        {message.subject && (
          <p className="mb-1 text-xs font-semibold">{message.subject}</p>
        )}
        {message.body && (
          <p className="whitespace-pre-wrap text-xs leading-relaxed">
            {message.body}
          </p>
        )}
      </div>
    </div>
  )
}
