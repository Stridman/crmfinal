import { Mail, MessageSquare, Phone, User, Smartphone, Building2 } from "lucide-react"
import { listInteractions } from "@/lib/supabase/server-queries"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDate } from "@/lib/utils"
import type { Interaction } from "@/lib/database.types"
import type { ComponentType } from "react"

const channelIcon: Record<Interaction["channel"], ComponentType<{ className?: string }>> = {
  email: Mail,
  whatsapp: MessageSquare,
  sms: Smartphone,
  phone_call: Phone,
  in_person: User,
  system: Building2,
}

const channelColor: Record<Interaction["channel"], "default" | "secondary" | "destructive" | "success" | "warning" | "info"> = {
  email: "info",
  whatsapp: "success",
  sms: "secondary",
  phone_call: "warning",
  in_person: "default",
  system: "secondary",
}

export default async function InteractionsPage() {
  let interactions: Interaction[] = []
  let loadError: string | null = null
  try {
    interactions = await listInteractions()
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Failed to load interactions"
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Interactions</h1>
        <p className="text-muted-foreground">
          Every email, WhatsApp message, call and meeting, automatically logged against the right lead.
        </p>
      </div>

      {loadError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {loadError}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
          <CardDescription>Showing the last 100 interactions across your agency.</CardDescription>
        </CardHeader>
        <CardContent>
          {interactions.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No interactions yet. Once you connect WhatsApp and email, they will appear here.
            </p>
          ) : (
            <div className="space-y-3">
              {interactions.map((i) => {
                const Icon = channelIcon[i.channel]
                return (
                  <div key={i.id} className="flex items-start gap-3 rounded-md border p-3">
                    <div className="rounded-full bg-sky-50 p-2">
                      <Icon className="h-4 w-4 text-sky-600" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-medium capitalize">
                          {i.subject || `${i.channel.replace("_", " ")} ${i.direction}`}
                        </p>
                        <Badge variant={channelColor[i.channel]} className="capitalize">
                          {i.channel.replace("_", " ")}
                        </Badge>
                        <Badge variant="outline" className="capitalize">
                          {i.direction}
                        </Badge>
                      </div>
                      {i.body && (
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{i.body}</p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDate(i.occurred_at)}
                        {i.from_address ? ` • from ${i.from_address}` : ""}
                        {i.to_address ? ` • to ${i.to_address}` : ""}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
