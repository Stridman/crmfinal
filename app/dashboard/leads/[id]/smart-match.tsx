import Link from "next/link"
import { Bed, Bath, Car, MapPin, MessageCircle, Sparkles } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatZAR } from "@/lib/utils"
import {
  buildWhatsAppLink,
  buildWhatsAppMessage,
  type SmartMatchResult,
} from "@/lib/leads/smart-match"

interface SmartMatchProps {
  matches: SmartMatchResult[]
  lead: {
    full_name: string
    whatsapp_number: string | null
    phone: string | null
  }
  agencyName: string
}

export function SmartMatchCarousel({ matches, lead, agencyName }: SmartMatchProps) {
  if (matches.length === 0) {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600" />
            <CardTitle className="text-base">Smart Match</CardTitle>
          </div>
          <CardDescription>Properties that match this lead's brief.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="py-6 text-center text-sm text-muted-foreground">
            No matching properties in the agency's catalogue yet. Add some listings
            on the Properties page to start matching.
          </p>
        </CardContent>
      </Card>
    )
  }

  const phone = lead.whatsapp_number || lead.phone
  const canSendWhatsApp = Boolean(phone)

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              <CardTitle className="text-base">Smart Match</CardTitle>
            </div>
            <CardDescription>
              Top {matches.length} properties matching the lead's inferred budget
              and preferred areas.
            </CardDescription>
          </div>
          <Badge variant="secondary" className="text-[10px]">
            {matches.length} matches
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2">
          {matches.map(({ property, score, reasons }) => {
            const address = [property.address_line1, property.suburb, property.city]
              .filter(Boolean)
              .join(", ")
            const message = buildWhatsAppMessage({
              leadName: lead.full_name,
              property,
              agencyName,
            })
            const link = canSendWhatsApp
              ? buildWhatsAppLink(phone!, message)
              : null
            return (
              <div
                key={property.id}
                className="flex w-[280px] shrink-0 snap-start flex-col rounded-md border bg-white p-3 shadow-sm"
              >
                <div className="aspect-video rounded-md bg-gradient-to-br from-sky-100 to-indigo-100" />
                <div className="mt-3 flex items-start justify-between gap-2">
                  <Link
                    href={`/dashboard/properties`}
                    className="line-clamp-1 text-sm font-medium hover:underline"
                    title={property.title}
                  >
                    {property.title}
                  </Link>
                  <Badge variant="outline" className="shrink-0 text-[10px]">
                    {Math.round(score)}%
                  </Badge>
                </div>
                {address && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3" />
                    <span className="line-clamp-1">{address}</span>
                  </p>
                )}
                <p className="mt-2 text-base font-bold text-sky-700">
                  {formatZAR(property.price)}
                </p>
                <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                  {property.bedrooms !== null && (
                    <span className="flex items-center gap-1">
                      <Bed className="h-3 w-3" /> {property.bedrooms}
                    </span>
                  )}
                  {property.bathrooms !== null && (
                    <span className="flex items-center gap-1">
                      <Bath className="h-3 w-3" /> {property.bathrooms}
                    </span>
                  )}
                  {property.garages !== null && (
                    <span className="flex items-center gap-1">
                      <Car className="h-3 w-3" /> {property.garages}
                    </span>
                  )}
                </div>
                {reasons.length > 0 && (
                  <ul className="mt-2 space-y-0.5">
                    {reasons.slice(0, 2).map((r) => (
                      <li key={r} className="text-[10px] text-muted-foreground">
                        • {r}
                      </li>
                    ))}
                  </ul>
                )}
                <Button
                  size="sm"
                  className="mt-3 w-full"
                  variant="outline"
                  disabled={!canSendWhatsApp}
                  asChild={canSendWhatsApp}
                >
                  {canSendWhatsApp ? (
                    <a
                      href={link!}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Opens WhatsApp with a pre-formatted message"
                    >
                      <MessageCircle className="mr-2 h-4 w-4" /> Send via WhatsApp
                    </a>
                  ) : (
                    <>
                      <MessageCircle className="mr-2 h-4 w-4" /> No phone on file
                    </>
                  )}
                </Button>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
