import Link from "next/link"
import { Building2, MessageSquare, ShieldCheck, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-indigo-50">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur">
        <div className="container mx-auto flex h-16 items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-7 w-7 text-sky-600" />
            <span className="text-xl font-bold">CRMprop</span>
          </div>
          <nav className="flex items-center gap-2">
            <Button variant="ghost" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild>
              <Link href="/signup">Get started</Link>
            </Button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="container mx-auto py-20 text-center">
        <span className="inline-block rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700">
          Built for South African real estate
        </span>
        <h1 className="mt-6 text-5xl font-bold tracking-tight sm:text-6xl">
          The AI-powered CRM that <span className="text-sky-600">sells</span> for you
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          Capture leads from Property24, PrivateProperty and Facebook. Automate WhatsApp follow-ups.
          Stay POPIA compliant and FICA-ready out of the box.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button size="lg" asChild>
            <Link href="/signup">Start free trial</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/login">Sign in to your agency</Link>
          </Button>
        </div>
      </section>

      {/* Features */}
      <section className="container mx-auto grid gap-6 pb-20 md:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <MessageSquare className="h-10 w-10 text-sky-600" />
            <h3 className="mt-4 text-xl font-semibold">WhatsApp-first</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Two-way WhatsApp Business conversations logged automatically against every lead.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <ShieldCheck className="h-10 w-10 text-emerald-600" />
            <h3 className="mt-4 text-xl font-semibold">POPIA & FICA</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Built-in consent tracking, document storage and audit trails for South African regulations.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <Sparkles className="h-10 w-10 text-indigo-600" />
            <h3 className="mt-4 text-xl font-semibold">AI automation</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Score, qualify and route leads automatically. AI-generated responses in the agent's tone.
            </p>
          </CardContent>
        </Card>
      </section>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} CRMprop. Made in South Africa 🇿🇦
      </footer>
    </div>
  )
}
