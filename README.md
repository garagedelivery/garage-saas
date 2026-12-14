# GarageDelivery

Estimates, repair orders and invoices for independent shops. Multi-tenant:
one deployment serves every shop, and Postgres row level security — not the
web pages — is what keeps one shop out of another's records.

Built to be **cheap to run and boring to maintain**: no servers to patch, no
queue, no ORM, no state library, no UI framework. Five dependencies.

---

## What works today

- **Sign in** by emailed link. No passwords to reset, no password table to leak.
- **Shop setup** — name, address, labour rate, tax, parts markup.
- **Customers and vehicles** — year/make/model/engine/VIN/plate/mileage.
- **Repair orders** — numbered per shop from 1001, with jobs, labour lines
  and parts lines. Estimate → sent → approved → in progress → complete →
  invoiced → paid.
- **Customer approval link** — the customer gets a private URL, ticks the
  jobs they want, types their name, and approves. Declined jobs drop out of
  the total automatically. They never sign in and never touch a table.
- **Invoice / print** — a clean page that prints on letter or A4; "save as
  PDF" in the print dialog is the PDF export.
- **AI labour guide** — suggests billable hours and the usual parts for a
  job on that vehicle, with a low/high range and a sentence of reasoning.
  Cached across all shops, so the same lookup is paid for once.

## What is not built yet

In rough order of what a paying shop will ask for first:

1. **Stripe billing** — the `shops` table has the columns; the checkout and
   webhook are not written. Until then nobody can actually pay you.
2. **Scheduling board** — day view with techs as columns.
3. **Staff invites** — `shop_users` supports advisor and tech roles, but
   there is no invite screen, so a shop is one login today.
4. **Photos and videos on a job** — the single biggest reason customers
   approve work. Supabase Storage, one bucket, RLS by shop.
5. **Payments** — taking the customer's card on the invoice.
6. **Parts inventory** — most small shops do not track it. Build last.

---

## Setting it up

### 1. Database

Supabase → SQL Editor → paste `db/schema.sql` → Run. Safe to re-run.

Then **Authentication → Email** and turn on magic links. To send through
Resend instead of Supabase's shared sender, set SMTP under Project Settings
→ Authentication → SMTP (`smtp.resend.com`, port 465, user `resend`,
password = your Resend API key).

### 2. Environment

Copy `.env.example` to `.env.local` and fill it in. On Vercel put the same
values in Project → Settings → Environment Variables.

`SUPABASE_SERVICE_ROLE_KEY` bypasses every security policy in the schema.
It must never be prefixed `NEXT_PUBLIC_` and must never be read from a
component that runs in the browser.

### 3. Run it

```
npm install
npm run dev
```

### 4. Deploy

Push to GitHub, import the repo in Vercel, set the env vars, point your
domain at it. Set `NEXT_PUBLIC_SITE_URL` to the real domain — the estimate
links are built from it — and add `https://yourdomain.com/auth/callback`
to Supabase → Authentication → URL Configuration → Redirect URLs.

---

## What it costs you to run

Fixed, no matter how many shops:

| | |
|---|---|
| Vercel Pro | $20/mo |
| Supabase Pro | $25/mo |
| Resend | $20/mo (50k emails) |
| **Total** | **$65/mo** |

Per shop, per month: a few cents of database and bandwidth, plus the AI
labour guide. At Haiku prices a lookup costs well under a cent, and the
cache means the twentieth shop asking for "front brakes, 2015 Civic" pays
nothing at all.

So at **$80/shop/month** you are break-even at one shop and the second one
is nearly all margin. Stripe takes 2.9% + 30¢ — about $2.62 of each $80.

The thing that actually breaks this model is support time, not hosting.
Price the add-on so a shop that phones you twice a week is still worth
having.

---

## A word about the labour guide

Mitchell1, ALLDATA and Motor sell labour times measured on real cars, backed
by a licence and by liability insurance. This is not that — it is a model's
estimate, and it will sometimes be wrong, usually by underquoting an awkward
job on a rusty car.

So it is built as a **suggestion the advisor edits**, never a number that
goes out on its own:

- the hours land in the input box; nothing is saved until a person submits it
- every accepted suggestion is stored with `source = 'ai_guide'`, so a shop
  can look back and see which hours came from the guide
- the caveat is printed next to the number, not buried in terms

Do not market it as a labour guide full stop. Market it as a first draft
that saves the advisor five minutes. If a shop quotes 1.2 hours because the
model said so and the job takes 3, the shop eats it — and then leaves.

---

## Layout

```
db/schema.sql           tables, row level security, the customer-link functions
lib/supabase/server.ts  db() = the shop's client; admin() = bypasses RLS
lib/labor-guide.ts      the AI call, the cache, the honesty
app/(app)/              everything behind a login
app/e/[token]/          the customer's estimate page — no login, no table access
public/brand/           logo files
```

Two rules worth keeping:

- **Money is integer cents.** It only becomes a string in `money()`.
- **Totals are a view, never a column.** A stored total goes stale the first
  time someone edits a line.
