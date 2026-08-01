# CRMprop

> AI-automated CRM built for South African real-estate agencies. POPIA-compliant, FICA-ready, WhatsApp and email automation out of the box.

## Tech stack

| Layer            | Tool                                         |
| ---------------- | -------------------------------------------- |
| Frontend         | **Next.js 14** (App Router) + **TypeScript** |
| Styling          | **Tailwind CSS** + **Shadcn UI** (Radix)     |
| Backend / DB     | **Supabase** (PostgreSQL)                    |
| Auth             | Supabase Auth (email + password)             |
| Storage          | Supabase Storage (FICA documents)            |
| Schema isolation | **Row Level Security (RLS)** at the DB level |

## Database schema

All tables live in the `public` schema and have RLS enabled. Every record is scoped to an
**agency** — agents can only ever see their own agency's data.

| Table            | Purpose                                                              |
| ---------------- | -------------------------------------------------------------------- |
| `agencies`       | The tenant. Every other record belongs to an agency.                 |
| `profiles`       | One row per Supabase auth user, linked to an agency.                 |
| `agents`         | Real-estate agents, with EAAB and FICA fields.                       |
| `leads`          | Prospects — budget, area, POPIA consent, FICA status.                |
| `fica_documents` | FICA documents attached to a lead or agent (POPI-safe storage).      |
| `properties`     | Listings — price, location, features, portal IDs.                    |
| `interactions`   | Email, WhatsApp, SMS, call logs against a lead.                      |

There is also a `v_leads_with_agent` view that denormalises the assigned agent's name.

### Row Level Security

RLS is enforced via two helper functions:

- `public.current_agency_id()` — returns the agency_id of the logged-in user.
- `public.current_agent_id()` — returns the agent id of the logged-in user.

Every policy uses these to filter rows to the current agency. See `supabase/02_rls.sql`.

### Storage

A `fica-documents` storage bucket is created with RLS so that files are also scoped to the
agency folder. File names must follow the pattern:

```
<agency_id>/<lead_id or agent_id>/<uuid>-<filename>
```

## Getting started

### 1. Create a Supabase project

- Go to [supabase.com](https://supabase.com) and create a new project.
- Copy the **Project URL** and **anon** key.

### 2. Run the SQL schema

In the Supabase SQL Editor, run the two files in order:

1. `supabase/01_schema.sql` — tables, types, indexes, triggers.
2. `supabase/02_rls.sql` — RLS policies, storage bucket, sign-up trigger, view.

### 3. Configure environment

Copy `.env.example` to `.env.local` and fill in your Supabase credentials:

```bash
cp .env.example .env.local
```

### 4. Install & run

```bash
cd crmprop
npm install
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) and sign up to create your agency.

## Project layout

```
crmprop/
├── app/
│   ├── layout.tsx                 # Root layout
│   ├── page.tsx                   # Landing page
│   ├── login/                     # Sign-in page
│   ├── signup/                    # Create-agency page
│   └── dashboard/
│       ├── layout.tsx             # Authenticated layout
│       ├── page.tsx               # Overview
│       ├── leads/                 # Leads list + new lead
│       ├── properties/            # Properties list
│       ├── interactions/          # Email / WhatsApp / call log
│       ├── agents/                # Team members
│       └── settings/              # Agency settings
├── components/
│   ├── ui/                        # Shadcn UI primitives
│   └── dashboard/                 # Sidebar, top bar
├── lib/
│   ├── supabase/                  # Browser, server, middleware clients
│   ├── database.types.ts          # Hand-written types matching the SQL
│   └── utils.ts                   # cn(), formatZAR(), formatDate()
├── supabase/
│   ├── 01_schema.sql              # Tables / types / indexes
│   └── 02_rls.sql                 # RLS / storage / triggers / view
├── middleware.ts                  # Supabase session refresh
└── .env.example
```

## Next steps (suggested roadmap)

- [ ] WhatsApp Business API integration (360dialog or Twilio)
- [ ] Email integration (Resend / Postmark)
- [ ] AI lead scoring with OpenAI / Anthropic
- [ ] FICA document upload UI + storage path generation
- [ ] Cross-posting to Property24 / PrivateProperty / Facebook Marketplace
- [ ] Subscription billing (PayFast or Stripe)
- [ ] Reporting & analytics dashboards

## License

Proprietary — © CRMprop.
