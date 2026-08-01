"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Building2,
  Home,
  LayoutDashboard,
  MessageSquare,
  Users,
  UsersRound,
} from "lucide-react"
import { cn } from "@/lib/utils"

const nav = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/board", label: "Agent board", icon: LayoutDashboard },
  { href: "/dashboard/leads", label: "Leads", icon: Users },
  { href: "/dashboard/properties", label: "Properties", icon: Home },
  { href: "/dashboard/interactions", label: "Interactions", icon: MessageSquare },
  { href: "/dashboard/agents", label: "Agents", icon: UsersRound },
  { href: "/dashboard/settings", label: "Agency", icon: Building2 },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="hidden w-64 shrink-0 border-r bg-white md:block">
      <div className="flex h-16 items-center gap-2 border-b px-6">
        <Building2 className="h-6 w-6 text-sky-600" />
        <span className="text-lg font-bold">CRMprop</span>
      </div>
      <nav className="flex flex-col gap-1 p-3">
        {nav.map((item) => {
          const Icon = item.icon
          const active = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-sky-50 text-sky-700"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}
