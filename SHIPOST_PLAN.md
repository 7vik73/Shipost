# Shipost — Project Plan

> **shipost.io** — Ship a feature, post about it automatically.
> Reference file. Use this when starting a new session to understand the full project context, decisions, and architecture.

> **Session preference:** Never write code unless explicitly asked. Explain concepts and guide through steps only.

---

## What This Tool Does

1. Listens for merged Pull Requests on GitHub via webhooks
2. Sends a Telegram message asking for context (image + text describing the feature)
3. You have a **5-minute window** to send context, then send a standalone trigger word (e.g. `go`)
4. Agent generates LinkedIn + Twitter posts using the PR diff + your context
5. Posts appear in dashboard for review and editing
6. You approve → Postiz publishes to LinkedIn + Twitter
7. If 5-minute window expires with no trigger word → PR appears in dashboard as "pending" for manual handling

---

## Tech Stack (Final — No Changes)

| Tool | Purpose |
|------|---------|
| Next.js (App Router) + TypeScript | Frontend + API route handlers + Server Actions |
| Convex | Database, real-time queries, scheduled jobs (5-min timer) |
| Clerk | Authentication (GitHub OAuth only) |
| GitHub Webhooks | Detects merged PRs |
| Telegram Bot API | Sends notifications, receives context from you |
| OpenRouter (free models) | AI post generation (`google/gemma-3-27b-it:free`) |
| Postiz (self-hosted on Railway) | Publishes to LinkedIn + Twitter |
| Upstash Redis | Rate limiting on webhook endpoint |
| Vercel | Hosting |

### Why each tool was chosen

- **Convex over Supabase/Neon**: Real-time dashboard updates without polling + built-in cancellable scheduled jobs (the 5-min timer). Replaces 3 separate services.
- **Clerk over NextAuth**: Less boilerplate, better UI, `getUserOauthAccessToken()` makes getting GitHub token easy from server side.
- **OpenRouter over direct Gemini/OpenAI**: One API key for 20+ models, free tier (50 req/day free, $10 one-time → 1000/day). No LangChain needed — just `fetch`.
- **Postiz over direct LinkedIn/Twitter API**: Open source, self-hostable, handles all OAuth with social platforms. You just call its REST API. Saves weeks of OAuth work.
- **Telegram over Sendblue/email**: Sendblue costs ~$100/month. Telegram Bot API is free forever.
- **No LangChain**: Overkill for this use case. One `fetch` call to OpenRouter is sufficient. Add LangChain later if complexity grows.

---

## Convex vs Next.js — What Goes Where

Only use Convex for what it's uniquely good at. Everything else stays in Next.js.

| File | Where | Why |
|------|-------|-----|
| `prs.ts` | Convex | Real-time dashboard updates via `useQuery` |
| `scheduler.ts` | Convex | Cancellable 5-min timer — no Next.js equivalent |
| `telegram.ts` | Convex | Simple DB mutations for chat ID, already touches DB |
| AI generation | Next.js (`/api/generate`) | Just a fetch call to OpenRouter |
| Postiz publishing | Next.js (`/api/publish`) | Just a fetch call, triggered by user action |

---

## Database Schema (Convex)

### `prs` table
```
_id                   — Convex auto ID
userTokenId           — Clerk token ID (e.g. "https://clerk.dev|user_abc123") — used for ownership
repoName              — string, e.g. "owner/repo"
prNumber              — number, e.g. 42
prTitle               — string, e.g. "feat: add user login"
prDiff                — string, summarized diff of changed files
mergedAt              — number (timestamp)
contextText           — string | null (text you send via Telegram)
contextImageUrl       — string | null (image you send via Telegram)
linkedinPost          — string | null
twitterPost           — string | null
status                — "pending" | "generated" | "published"
scheduledJobId        — string | null (Convex scheduled job ID, needed to cancel)
```

### `telegramChats` table
```
_id                   — Convex auto ID
userTokenId           — Clerk token ID (links to the user)
chatId                — number (Telegram chat ID)
```

> `telegramChats` links your Telegram chat to your Clerk account.
> Needed because the GitHub webhook has no user session — the app must know which Telegram chat to message when a PR merges.

### Status rules
| Status | Set when | Shown in dashboard |
|--------|----------|--------------------|
| `pending` | PR merges (webhook fires) OR 5-min window expires without trigger | ✅ Yes |
| `generated` | AI finishes generating BOTH posts completely | ✅ Yes |
| `published` | Postiz confirms posts went live on both platforms | ❌ No (hidden) |

During AI generation the status stays `pending` — it only becomes `generated` when both posts are fully ready.

---

## Project File Structure

```
/app
  /api
    /webhooks/github/route.ts     — GitHub webhook handler (no auth, validates HMAC signature)
    /telegram/route.ts            — Telegram bot webhook handler
    /generate/route.ts            — Calls OpenRouter → saves posts to Convex
    /publish/route.ts             — Calls Postiz API → updates status to published
  /(auth)
    /sign-in/[[...sign-in]]/page.tsx  — Clerk sign-in page (GitHub only)
  /(dashboard)
    /layout.tsx                   — Protected layout (checks Clerk auth)
    /page.tsx                     — Repo list (Server Component)
    /[...repoName]/page.tsx       — PR list for selected repo (has client component inside)
    /[...repoName]/[prId]/page.tsx — PR detail + post editor (Server Component shell)
  /layout.tsx                     — Root layout: ClerkProvider + ConvexClientProvider
/convex
  /prs.ts                         — Queries + mutations for PRs table
  /telegram.ts                    — Save/get telegram chat ID mutations
  /scheduler.ts                   — 5-min timer scheduling and cancellation
  /auth.config.ts                 — Clerk + Convex JWT connection
  /schema.ts                      — Convex table schema definitions
  /_generated/                    — Auto-generated by Convex CLI (do not edit)
/components
  /pr-list.tsx                    — CLIENT component (real-time PR list via useQuery)
  /post-editor.tsx                — Post edit form (LinkedIn + Twitter text areas)
  /context-form.tsx               — Optional context form for pending PRs
/lib
  /telegram.ts                    — Helper: send Telegram message
  /github.ts                      — Helper: fetch PR diff from GitHub REST API
/middleware.ts                    — Clerk middleware (protects dashboard routes)
.env.local                        — All environment variables (see list below)
```

---

## Rendering Strategy

This project uses **React Server Components (RSC) by default** with one exception.

### Server Components + fetch with cache (no `useClient`)
Most of the app is server-rendered. Data is fetched on the server, never exposed to the client bundle.

| Page | Data fetched | Cache strategy |
|------|-------------|----------------|
| `/` (repo list) | GitHub API — user's repos | `revalidate: 60` (repos don't change often) |
| `/[...repoName]` shell | PR diff from GitHub API | `cache: "force-cache"` (diff never changes after merge) |
| `/[...repoName]/[prId]` | PR diff detail | `cache: "force-cache"` |

### One Client Component — `pr-list.tsx`
The PR list inside `/[...repoName]/page.tsx` is the **only** client component. It uses Convex's `useQuery` for real-time updates — when a PR's status changes from `pending` to `generated`, the list updates instantly without a page refresh.

```tsx
// components/pr-list.tsx
'use client'
import { useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'

export function PRList({ repoName }: { repoName: string }) {
  const prs = useQuery(api.prs.listByRepo, { repoName })
  // renders PR cards with live status
}
```

The parent page (`/[...repoName]/page.tsx`) is a Server Component that passes `repoName` as a prop to this client component.

### Server Actions for mutations
All user-triggered data changes use Next.js Server Actions — no client-side fetch calls needed.

| Action | Trigger |
|--------|---------|
| Generate posts | "Generate" button on pending PR |
| Publish posts | "Publish" button on generated PR |
| Save context form | Form submit on pending PR detail page |

---

## Environment Variables

```env
# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CLERK_JWT_ISSUER_DOMAIN=https://your-app.clerk.accounts.dev

# Convex
NEXT_PUBLIC_CONVEX_URL=https://...convex.cloud

# GitHub
GITHUB_WEBHOOK_SECRET=your_webhook_secret

# Telegram
TELEGRAM_BOT_TOKEN=your_bot_token
TELEGRAM_CHAT_ID=your_personal_chat_id

# OpenRouter
OPENROUTER_API_KEY=sk-or-...

# Postiz (self-hosted)
POSTIZ_API_KEY=your_postiz_api_key
POSTIZ_BASE_URL=https://your-postiz.railway.app

# Upstash Redis (rate limiting)
UPSTASH_REDIS_REST_URL=https://...upstash.io
UPSTASH_REDIS_REST_TOKEN=...
```

---

## Complete Feature Flow

```
PR merged on GitHub
        ↓
POST /api/webhooks/github
  → validate X-Hub-Signature-256 (HMAC-SHA256)
  → check action="closed" AND merged=true
  → GET /repos/{owner}/{repo}/pulls/{number}/files (GitHub API)
  → save PR to Convex (status: "pending", scheduledJobId saved, repoName: "owner/repo")
  → ctx.scheduler.runAfter(5 * 60 * 1000, ...) in Convex
  → send Telegram message:
    "🔀 PR merged: 'feat: add login' in my-repo
     Send me context (image and/or text), then send your trigger word when ready."
        ↓
You reply in Telegram:
  → send image → saved as contextImageUrl on PR record
  → send text  → saved as contextText on PR record
  → send standalone trigger word "go" (entire message = just "go")
        ↓
POST /api/telegram
  → detects standalone trigger word
  → calls Convex mutation: cancel scheduled job (ctx.scheduler.cancel)
  → calls POST /api/generate
        ↓
POST /api/generate
  → fetches PR record from Convex (diff + contextText + contextImageUrl)
  → calls OpenRouter: google/gemma-3-27b-it:free
  → prompt includes PR title + diff + contextText + contextImageUrl
  → parses response: { linkedinPost, twitterPost }
  → saves both posts to Convex
  → updates status: "generated"
        ↓
Dashboard (pr-list.tsx useQuery) updates in real-time
  → PR card shows status: generated
  → you click the PR
        ↓
/[...repoName]/[prId]/page.tsx
  → shows LinkedIn post in editable textarea
  → shows Twitter post in editable textarea (with 280 char counter)
  → "Publish" button
        ↓
POST /api/publish (Server Action)
  → GET {POSTIZ_BASE_URL}/integrations → find LinkedIn + Twitter integration IDs
  → POST {POSTIZ_BASE_URL}/posts with both posts
  → on success → Convex mutation: status: "published"
  → PR disappears from dashboard
```

### 5-minute window expired path
```
5 minutes pass, no trigger word sent
        ↓
Convex scheduled job fires
  → clears scheduledJobId on PR record
  → PR stays status: "pending" in dashboard
        ↓
You open dashboard → select pending PR
  → optional context form (text + image upload, both optional)
  → click "Generate Posts"
        ↓
Same /api/generate flow above
  → if no context provided → uses PR diff only
```

---

## Build Order (Phases)

Build strictly in this order. Each phase produces something fully working.

### Phase 1 — Auth + Dashboard Shell ✅ COMPLETE
- Install and configure Clerk (GitHub OAuth only, `repo` scope)
- Configure Convex + `auth.config.ts` for Clerk JWT
- `ConvexClientProvider` wrapped inside `ClerkProvider` in root layout
- Clerk middleware protecting all dashboard routes
- Dashboard `/` page: server component, fetches repos via `getUserOauthAccessToken()` from Clerk
- `/[repo]` page: shell with `PRList` client component (shows empty list)
- One-time setup: connect Telegram (bot sends a code, you enter it → saves `chatId` to `telegramChats` table)

**✅ Result: You can log in with GitHub and see your repos**

### Phase 2 — GitHub Webhook
- Create webhook on GitHub repo pointing to `https://yourdomain.com/api/webhooks/github`
- Route handler validates HMAC signature
- Fetches PR diff from GitHub API
- Saves PR record to Convex (`status: "pending"`)
- Schedules 5-min Convex job (saves `scheduledJobId`)
- Sends Telegram message

**✅ Result: PRs appear in dashboard when merged, Telegram notification received**

### Phase 3 — Telegram Bot
- Create bot via `@BotFather`, set webhook to `https://yourdomain.com/api/telegram`
- Route handler parses incoming messages
- Image messages → download from Telegram → save `contextImageUrl` to Convex
- Text messages → save `contextText` to Convex (never treat as trigger unless message is standalone trigger word)
- Standalone trigger word → cancel Convex scheduled job → call `/api/generate`
- Trigger word detection: `message.text.trim().toLowerCase() === "go"` (entire message must be just the trigger word)

**✅ Result: Full Telegram flow works end to end**

### Phase 4 — AI Post Generation
- Route handler `/api/generate`
- Calls OpenRouter with PR diff + context
- Prompt structure:
  ```
  You are a developer advocate. Based on the following GitHub PR, generate:
  1. A LinkedIn post (150-300 words, professional tone, relevant hashtags)
  2. A Twitter/X post (under 280 characters, punchy, 1-2 hashtags)

  PR Title: {prTitle}
  Files changed: {prDiff}
  Developer context: {contextText or "not provided"}

  Respond in JSON: { "linkedin": "...", "twitter": "..." }
  ```
- Parses JSON response → saves to Convex → updates `status: "generated"`

**✅ Result: AI generates posts automatically after trigger word**

### Phase 5 — Dashboard Editor + Publishing
- PR detail page shows editable textareas for both posts
- Twitter character counter (red when over 280)
- "Publish" server action → calls Postiz API → updates status to `"published"`
- PR disappears from dashboard on publish
- Pending PR detail page shows optional context form + "Generate Posts" button

**✅ Result: Full end-to-end flow works**

### Phase 6 — Postiz Integration
- Self-host Postiz on Railway (one-time setup, free with $5 credit)
- Connect LinkedIn + Twitter accounts in Postiz UI
- Postiz API calls in `/api/publish`
- If image context was provided, upload to Postiz `/upload` first, then attach to post

**✅ Result: Posts actually go live on LinkedIn + Twitter**

### Phase 7 — Rate Limiting + Error Handling
- Upstash Redis rate limiting on `/api/webhooks/github` (max 10 req/min)
- Error states in dashboard (generation failed, publish failed — with retry button)
- Loading state during AI generation
- Handle OpenRouter free model rate limit (10 req/min) — retry with backoff

**✅ Result: Production-ready**

---

## Key Technical Details

### GitHub Webhook signature validation
```typescript
// app/api/webhooks/github/route.ts
import crypto from "crypto"
import { NextRequest, NextResponse } from "next/server"

export async function POST(req: NextRequest) {
  const body = await req.text()
  const sig = req.headers.get("x-hub-signature-256") ?? ""
  const expected = "sha256=" + crypto
    .createHmac("sha256", process.env.GITHUB_WEBHOOK_SECRET!)
    .update(body)
    .digest("hex")

  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
  }

  const payload = JSON.parse(body)
  if (payload.action !== "closed" || !payload.pull_request?.merged) {
    return NextResponse.json({ ok: true }) // not a merge, ignore
  }
  // ... rest of handler
}
```

### Convex 5-minute timer with cancellation
```typescript
// convex/scheduler.ts
export const scheduleTimeout = mutation({
  args: { prId: v.id("prs"), chatId: v.number() },
  handler: async (ctx, args) => {
    const scheduledJobId = await ctx.scheduler.runAfter(
      5 * 60 * 1000,
      internal.scheduler.onTimeout,
      { prId: args.prId }
    )
    await ctx.db.patch(args.prId, { scheduledJobId })
  },
})

export const cancelTimeout = mutation({
  args: { prId: v.id("prs") },
  handler: async (ctx, args) => {
    const pr = await ctx.db.get(args.prId)
    if (pr?.scheduledJobId) {
      await ctx.scheduler.cancel(pr.scheduledJobId)
      await ctx.db.patch(args.prId, { scheduledJobId: null })
    }
  },
})

export const onTimeout = internalMutation({
  args: { prId: v.id("prs") },
  handler: async (ctx, args) => {
    // Just clear the scheduled job ID — PR stays "pending" in dashboard
    await ctx.db.patch(args.prId, { scheduledJobId: null })
  },
})
```

### Telegram trigger word detection
```typescript
// app/api/telegram/route.ts
const TRIGGER_WORD = "go" // change to whatever you want

const text = message.text?.trim().toLowerCase()
const isStandaloneTrigger = text === TRIGGER_WORD
// Only fires if the ENTIRE message is just the trigger word
// "I just completed the go feature" does NOT trigger
// "go" by itself DOES trigger
```

### OpenRouter call (no LangChain needed)
```typescript
// app/api/generate/route.ts
const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: "google/gemma-3-27b-it:free",
    messages: [
      {
        role: "user",
        content: contextImageUrl
          ? [
              { type: "image_url", image_url: { url: contextImageUrl } },
              { type: "text", text: prompt },
            ]
          : prompt,
      },
    ],
    response_format: { type: "json_object" }, // ensures JSON response
  }),
})
const data = await res.json()
const { linkedin, twitter } = JSON.parse(data.choices[0].message.content)
```

### Getting GitHub token from Clerk (server-side only)
```typescript
import { auth, clerkClient } from "@clerk/nextjs/server"

const { userId } = await auth()
const client = await clerkClient()
const response = await client.users.getUserOauthAccessToken(userId!, "github")
const githubToken = response.data[0]?.token
```

### Postiz post creation
```typescript
// app/api/publish/route.ts
const baseUrl = process.env.POSTIZ_BASE_URL + "/public/v1"
const headers = { Authorization: process.env.POSTIZ_API_KEY!, "Content-Type": "application/json" }

// Get integration IDs
const { integrations } = await fetch(`${baseUrl}/integrations`, { headers }).then(r => r.json())
const twitterId = integrations.find((i: any) => i.type === "x")?.id
const linkedinId = integrations.find((i: any) => i.type === "linkedin")?.id

// Publish
await fetch(`${baseUrl}/posts`, {
  method: "POST",
  headers,
  body: JSON.stringify({
    type: "now",
    date: new Date().toISOString(),
    posts: [
      {
        integration: { id: twitterId },
        value: [{ content: twitterPost, image: [] }],
        settings: { __type: "x", who_can_reply_post: "everyone" },
      },
      {
        integration: { id: linkedinId },
        value: [{ content: linkedinPost, image: [] }],
        settings: { __type: "linkedin" },
      },
    ],
  }),
})
```

---

## One-Time Setup Checklist (Before First Run)

- [ ] Create Clerk app → enable GitHub OAuth only → add `repo` scope → get publishable + secret keys
- [ ] Create Convex project → connect Clerk via Convex dashboard integration
- [ ] Create GitHub OAuth App in GitHub Settings → add to Clerk as custom credentials
- [ ] Register GitHub Webhook on your repo → point to `/api/webhooks/github` → subscribe to `pull_request` events
- [ ] Create Telegram bot via `@BotFather` → get `BOT_TOKEN`
- [ ] Set Telegram webhook: `POST https://api.telegram.org/bot{TOKEN}/setWebhook?url=https://yourdomain.com/api/telegram`
- [ ] Sign up for OpenRouter → get API key (free tier works)
- [ ] Deploy Postiz on Railway → connect LinkedIn + Twitter accounts in Postiz UI → get API key
- [ ] Create Upstash Redis database → get REST URL + token
- [ ] Deploy to Vercel → add all env vars

---

## Cost Breakdown

| Service | Cost |
|---------|------|
| Vercel | Free |
| Convex | Free (1M function calls/month) |
| Clerk | Free (up to 10,000 MAU) |
| Telegram Bot API | Free forever |
| OpenRouter | Free (50 req/day) or $10 one-time credit → 1000 req/day |
| Postiz on Railway | Free ($5 credit included) |
| Upstash Redis | Free (10k commands/day) |
| GitHub Webhooks | Free |
| **Total** | **$0 to start, max $10 one-time** |

---

## Current Progress

### Phase 1 — ✅ COMPLETE (with notes)

**What's built and working:**
- Next.js 16 + TypeScript + Tailwind v4 + pnpm at `~/Documents/MyApps/shipost`
- shadcn/ui initialized (uses Base UI not Radix — no `asChild` prop, use `render` prop instead)
- Dark/light mode with `next-themes` + `ModeToggle` component
- Clerk auth with GitHub + Google OAuth
- Convex connected to Clerk via `ConvexProviderWithClerk`
- Dashboard layout with `SidebarProvider` + `AppSidebar` + `SidebarInset`
- Repo list page fetches real GitHub repos using Clerk OAuth token
- `[repo]/page.tsx` shows empty state "No merged PRs yet"
- Route protection with `auth.protect()` in `src/proxy.ts`
- Type check and build pass with zero errors

**Important notes for next session:**
- shadcn uses **Base UI** (not Radix) — never use `asChild`, use `render={<Component />}` prop instead
- Clerk dev instance uses shared GitHub OAuth — cannot add custom scopes (like `repo`) until production
- `convex/tasks.ts` exists from quickstart — can be deleted, not used in the project
- `convex/prs.ts` does NOT exist yet — needs to be created in Phase 2
- `[...repoName]/page.tsx` is currently a plain server component with hardcoded text — needs to be converted to use `PRList` client component with `useQuery` when `convex/prs.ts` is created
- `convex/schema.ts` does NOT exist yet — needs to be created before Phase 2

**Current file structure:**
```
src/
  proxy.ts                          ← Clerk middleware (auth.protect())
  app/
    layout.tsx                      ← ClerkProvider > ThemeProvider > ConvexClientProvider
    ConvexClientProvider.tsx        ← ConvexProviderWithClerk wrapper
    globals.css
    (dashboard)/
      layout.tsx                    ← SidebarProvider + AppSidebar + main
      page.tsx                      ← Repo list (server component, fetches GitHub API)
      [...repoName]/
        page.tsx                    ← PR list (currently plain server component, needs PRList client component)
  components/
    web/
      app-sidebar.tsx               ← Sidebar with hardcoded repos (needs real repos later)
      ModeToggle.tsx
      theme-provider.tsx
    ui/                             ← shadcn components (Base UI based)

convex/
  auth.config.ts                    ← Clerk JWT config
  tasks.ts                          ← FROM QUICKSTART — DELETE THIS
  schema.ts                         ← DOES NOT EXIST YET — create in Phase 2
  prs.ts                            ← DOES NOT EXIST YET — create in Phase 2
```

---

### Phase 2 — ⬜ NOT STARTED (Next)

**What to build:**
1. `convex/schema.ts` — define `prs` and `telegramChats` tables (fields: `userTokenId`, `repoName`, etc.)
2. `convex/prs.ts` — `listByRepo` query + `createPR` mutation
3. `convex/scheduler.ts` — 5-min timer with cancel
4. `src/app/api/webhooks/github/route.ts` — webhook handler
5. `src/lib/github.ts` — helper to fetch PR diff
6. Rename `[repo]` folder → `[...repoName]`, update `page.tsx` to pass `repoName` to `PRList` client component
7. Create `src/components/web/pr-list.tsx` — client component with `useQuery`
8. Fix repo card links in `(dashboard)/page.tsx` to use `repo.full_name`
9. Delete `convex/tasks.ts`

**Start here:**
Create `convex/schema.ts` first using the schema from the Database Schema section of this plan. Then run `pnpm dlx convex dev` to sync.



- GitHub Webhooks + HMAC signature validation
- Telegram Bot API (webhooks, photo handling, message parsing)
- Convex (real-time queries, mutations, scheduled functions, cancellation)
- Clerk (OAuth, getting OAuth tokens server-side)
- OpenRouter (LLM API calls, multimodal with images)
- Next.js App Router patterns (RSC, Server Actions, route handlers)
- Postiz REST API (programmatic social media publishing)
- Rate limiting with Upstash Redis
- Real-world async flow design (webhooks → timers → AI → publishing)

---

## Design System

### Project Name
**Shipost** — domain: shipost.io

### Style
- Minimal and clean — like Linear or Vercel dashboard
- Both dark and light mode with a toggle in the navbar
- No gradients, no animations, no flashy effects

### Libraries (all free)

| Library | Purpose | How to add |
|---------|---------|-----------|
| shadcn/ui | Core components (everything) | `npx shadcn@latest init` |
| shadcn/ui Blocks | Pre-built dashboard layout with sidebar + header | `npx shadcn add sidebar-10` |
| next-themes | Dark/light mode toggle | `npm install next-themes` |
| Origin UI | Extra component variants when needed | Copy-paste from originui.com |
| Tremor | Charts/KPI cards if needed later | `npx shadcn add https://npm.tremor.so/r/area-chart` |

### Core Components to Install Upfront
```bash
npx shadcn add sidebar card badge table textarea dialog button input label separator skeleton toast
```

### Dashboard Layout (from shadcn Blocks)
Use the official sidebar block as the shell — it includes:
- Collapsible left sidebar (repos list)
- Top header bar (with dark/light toggle + user avatar from Clerk)
- Main content area
```bash
npx shadcn add sidebar-10
```

### Status Badge Colors
Use shadcn Badge component with variants:
- `pending` → `variant="secondary"` (muted)
- `generated` → `variant="default"` (blue/primary)
- `published` → not shown in dashboard (hidden)

### Dark/Light Mode Setup
```bash
npm install next-themes
```
Add `ThemeProvider` wrapping the root layout. shadcn components switch automatically via CSS variables. Add a `ModeToggle` button in the navbar header.

### CSS Rule for Developers Bad at CSS
- Never write custom CSS classes
- Use only shadcn component `variant` and `size` props for styling
- Use only layout Tailwind classes: `flex`, `grid`, `gap-*`, `p-*`, `m-*`, `w-*`, `h-*`
- Never manually set colors, borders, shadows — shadcn theme handles it
- To change the color theme globally, edit CSS variables in `app/globals.css` only

### Tailwind Config
`tailwind.config.ts` must have `darkMode: ["class"]` — set automatically by `npx shadcn init`.
