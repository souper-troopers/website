# Souper Troopers Website

## Stack (decided 2026-08-08 — do not change without asking the user first)
- **Framework:** Astro
- **Interactivity:** Svelte 5, using **runes** syntax (`$state`, `$derived`, etc.) — not Svelte 4 stores or `export let` reactive statements. If unsure which syntax an example uses, default to runes.
- **Content:** Sanity (headless CMS), project `wqa0no5g` / dataset `production`. Schema lives in `studio/schemaTypes/` in this repo; content lives in Sanity's hosted dataset, fetched at build time via `src/lib/sanity.ts`. Live since 2026-08-08 — six types (`successStory`, `teamMember`, `partner`, `product`, `impactStat`, `siteSettings`), all wired into the site's pages. Structural/rarely-changing copy (CAST steps, Humanity Hub services list, hero headline) intentionally stays hardcoded in `.astro` files, not in Sanity.
- **Hosting:** Vercel or Netlify (static/JAMstack deploy, auto HTTPS/CDN, no server to maintain).
- **Shop/checkout:** ~~Stripe Checkout or Snipcart~~ **corrected 2026-08-09**: Stripe doesn't support South African merchant accounts directly (routes through Paystack, its African arm), and Snipcart has no native Paystack support (would need a fully custom gateway integration, defeating the point of using Snipcart). If real checkout is built, it's **Paystack direct** — own cart, one small piece of backend automation to hand off to Paystack's hosted payment page. See `docs/shop-checkout-decision.md` — whether to build this at all yet (vs. staying with the current manual request-and-confirm flow) is still open, pending Kerry's read on actual order volume.
- **Donations:** link out to the org's existing/new donation platform rather than building custom payment infra.

## Working agreement
- The user must be consulted before any tech/stack choice or change — do not swap frameworks, CMS, or hosting providers unilaterally.
- **Content backups (built 2026-08-09)**: `.github/workflows/sanity-backup.yml` exports the production Sanity dataset weekly and pushes it to a separate **private** repo, `souper-troopers/website-backups` — kept out of this (public) repo since exports likely contain personal data (beneficiary names/stories, contact details, unpublished drafts). Both required secrets are set on `website`: `SANITY_API_TOKEN` (Viewer/read-only) and `BACKUP_REPO_TOKEN` (fine-grained PAT, write-scoped to `website-backups` only). **Gotcha (corrected 2026-08-09 — worse than first thought)**: GitHub requires a workflow file to exist on the **default branch** before it can be run *at all* via `workflow_dispatch` — not just for the `schedule` trigger. Confirmed by trying `gh workflow run` against `dev`: 404, "workflow not found on the default branch." So this can't even be test-run until merged to `main`, not just left to activate its cron later. This also doubles as the migration path if ever needed.
  - **Hardened 2026-08-11 — three additions, none of them yet run in CI.** The workflow now (a) verifies the export before trusting it, (b) applies a retention policy, and (c) emits a heartbeat to an external monitor. **The cron only ever reads `main`**, so none of this is live until `dev` is merged; every Sunday before that takes a backup with the old, unchecked workflow.
    - **Verification step** — rejects the export if the archive is missing/under 10KB, has no `data.ndjson`, contains fewer than 25 documents, or contains **zero assets**. Motivation: `sanity dataset export` can exit 0 having produced something useless (most plausibly a narrowed/partially-revoked API token returning a fraction of the documents), and without this that tarball gets committed *and* reported as a success — a green monitor guarding a worthless archive. Documents and assets are fetched in separate passes, hence the separate zero-asset check; a text-only backup would lose every image on restore. Tested against six synthetic tarballs, not in CI. **25 is a catastrophe floor, not a correctness check** — it catches 42→3, not 42→30. Catching that needs comparing against the previous backup, which means moving the repo clone ahead of the verify step; deliberately deferred as it means reordering an untestable workflow.
    - **Retention policy** — every weekly for 8 weeks, then first-of-month for a year, then first-of-year forever. Every snapshot is a *full* copy (documents + assets), not a diff, so without this the folder grows by a complete copy of the site's content every week. Simulated over 3 years: settles at ~22 files instead of 157. Has an abort guard — a policy that would delete today's backup or all backups is treated as a bug, not a valid outcome. **`git rm` does not shrink a git repo**: pruned blobs stay in history, so this caps what you *see*, not what GitHub *stores*. Irrelevant at current sizes (all product images are ≤600px); becomes real if the high-resolution originals we're asking Kerry for ever land, at which point GitHub Releases (which delete cleanly) is the migration.
    - **Dead-man's-switch, not failure alerting.** Every likely failure here is *silent*: a disabled schedule doesn't run, so it doesn't fail, so nothing notifies anyone. The workflow pings an external monitor (`HEALTHCHECK_URL` repo secret) on success and `/fail` on failure; the monitor alerts when a weekly ping *doesn't arrive*. The job can therefore only ever prevent an alert by succeeding — it can never make silence look like success. **Deliberately external to GitHub**: a monitor must not share fate with the thing it monitors, and two of the three failure modes below are GitHub itself stopping.
  - **The two things that will silently kill this** (both unresolved as of 2026-08-11):
    1. ~~**`BACKUP_REPO_TOKEN` expires Tue 8 September 2026**~~ **Moot — checked 2026-09-13.** The workflow authenticates with a GitHub App (the PAT was retired 2026-08-11) and no longer references `BACKUP_REPO_TOKEN`; the weekly run succeeded on 13 September, after the expiry. The original note follows for history. (confirmed 2026-08-11). It's a fine-grained PAT and those carry a mandatory expiry. When it lapses the push step fails every week forever — with the heartbeat live this at least alerts, but it still needs a human to rotate it. Not reachable via API (`/orgs/{org}/personal-access-tokens` 404s unless the org enforces PAT-approval policies, and needs `admin:org`); read it manually from the creating account's Settings → Developer settings → Fine-grained tokens. **Note this falls *before* the 19 Oct checkpoint below, so it is the next thing due.** The permanent fix is a **deploy key** on `website-backups` instead of a PAT — deploy keys don't expire and are scoped to the single repo, which is both safer and less maintenance; it needs the clone/push switching from HTTPS to SSH.
    2. **GitHub disables scheduled workflows after 60 days of repo inactivity.** Invisible while the repo is busy; near-certain once the site launches and commits stop.
  - **Checkpoint — Mon 19 Oct 2026**: the first run that actually prunes anything is **Sunday 18 October 2026**, dropping `production-2026-08-16.tar.gz`. Open that run's "Apply retention policy" step and confirm the log reads `Retention: kept N, pruned 1: ...` rather than "nothing to prune". Note `production-2026-08-09.tar.gz` is the earliest backup, so it is both the first-of-month and first-of-year anchor and is **kept permanently** — don't read its survival as a bug.
- **Git workflow (added 2026-08-09, cost-driven):** do day-to-day commits on the `dev` branch, not `main`. Netlify auto-deploys `main` on every push (a production deploy, 15 Netlify credits each on the Free plan — 300/month total) and pushing every small commit straight to `main` burns through that fast. Push to `dev` freely (no production-deploy cost), then merge `dev` → `main` only when actually ready to ship a batch of changes to the live preview.
  - **The full credit picture (confirmed against Netlify's docs 2026-08-12, after the team hit its cap mid-cycle).** Metered: **production deploys 15 credits each**, web bandwidth **20 credits/GB**, web requests **2 credits/10,000**, functions compute **10 credits/GB-hour**. **Not metered at all: branch deploys, deploy previews, and failed deploys** — so the `dev` workflow above genuinely costs nothing, and Netlify Forms submissions are free too. At this site's traffic, bandwidth and requests are noise; **production deploys are effectively the entire bill**, which puts the Free plan at exactly **20 production deploys per month**. That's ample for the post-launch steady state (Kerry edits a batch in Sanity, then one manual redeploy) and tight during a build phase like 8–12 August, which is what exhausted it.
  - **Branch deploys are the free escape hatch when credits run out.** Production deploys pause; branch and preview deploys keep working. A branch deploy of `dev` gives a stable URL to show Kerry at zero cost — worth reaching for before paying to raise the ceiling.
  - **Plan-change timing is asymmetric.** Upgrades take effect *immediately*, reset the billing cycle, and are prorated; downgrades wait for a cycle boundary and are not prorated, and unused credits are wiped when they land. So a "just for this month" upgrade may bill for two. Personal is $9/mo for 1,000 credits (~66 production deploys). Neither Free nor Personal rolls credits over.
  - **Ruled out as a credit drain (checked 2026-08-12):** the Sanity → Netlify rebuild webhook. `sanity hooks logs "Netlify rebuild" --project-id wqa0no5g` shows exactly four fires, all on 2026-08-09 between 06:25 and 06:33 — the original verification run — and nothing since. It is still disabled as intended. Re-check this first if credits ever vanish unexplained, since a re-enabled hook spends 15 credits per Sanity save.

**Sanity gotcha — document IDs must not contain a dot (found 2026-08-10):** Sanity treats any document whose `_id` contains a `.` as a *private* document, readable only with an authenticated token. Creating docs with tidy namespaced ids like `bbbeeBenefit.esg` succeeds and they show up in the Studio and in token-authenticated queries, but the site's tokenless client (`src/lib/sanity.ts`) silently gets `[]` back — no error, just an empty section. Use hyphens (`bbbeeBenefit-esg`) or Sanity's generated random ids instead. Worth checking first if a Sanity-driven section ever renders empty despite the content existing.

## Publish → rebuild pipeline
This is a static site (`output: "static"`) — pages are pre-rendered once at build time, so a Sanity edit alone doesn't change the live site. A Sanity webhook ("Netlify rebuild", id `IQSKUBSymrG2dmll`) POSTs to a Netlify build hook whenever a document changes in `production`, which triggers a fresh `astro build` and redeploy. Verified working 2026-08-09.

**⚠️ Disabled (`isDisabledByUser: true`) since 2026-08-09 — and decided (2026-08-10) to stay off deliberately**, not just paused during Studio experimentation. Per-edit auto-rebuild costs a 15-credit Netlify production deploy on every single Sanity save; manual redeploy after a batch of edits is more cost-effective and is now the intended workflow going forward (including post-launch). The hook itself is being left configured (not deleted) in case auto-rebuild is ever wanted again — re-enable by PATCHing `{"isDisabledByUser": false}` to `https://api.sanity.io/v2025-08-04/hooks/projects/wqa0no5g/IQSKUBSymrG2dmll` if that changes. Until/unless re-enabled, content edits in Sanity will NOT show up on the live site without a manual deploy — via the Deploys page (https://app.netlify.com/projects/souper-troopers/deploys?filter=main → "Trigger deploy"), or hitting the build hook URL directly. This is Kerry/Shan's normal publish step now; see "Kerry & Shan need access to" below.

**Gotcha if this ever needs recreating:** Sanity's webhook API (`POST /v2025-08-04/hooks/projects/{projectId}`) accepts a hook with `rule: null` without complaint, but a null rule silently matches nothing — the hook exists and looks fine in `sanity hooks list`, but never fires, with zero entries in `sanity hooks logs`. It needs an explicit rule set via `PATCH`: `{"rule": {"on": ["create", "update", "delete"], "filter": "true"}}`. Confirmed via the webhook's `attempts` endpoint (`GET /v2025-08-04/hooks/projects/{projectId}/{hookId}/attempts`) — that's the reliable way to check whether a webhook has actually ever fired, rather than trusting that "exists" means "works."

## "Publish" button in the Studio (built 2026-08-12) — replaces giving Kerry & Shan Netlify logins
Since auto-rebuild is deliberately off (above), publishing is a manual step. The plan until now was to invite Kerry/Shan to the Netlify team and send them the Deploys page. **That plan doesn't work on the current plan tier**: Free and Personal are both "Audience: Individual", and **Pro ($20/mo) is the only Netlify plan with team members at all** (unlimited, no per-seat cost). So the documented approach silently required a $20/mo upgrade.

It isn't needed. **Build hooks require no authentication** — Netlify's own wording is that the URL "contains a unique, non-guessable path but no other form of authentication" — so anyone holding the URL can publish, with no Netlify account. The button lives where the editing already happens:

- **`studio/tools/PublishTool.tsx`**, registered via `tools: (prev) => [...prev, …]` in `sanity.config.ts` (**the function form, not an array** — an array replaces the plugins' own tools and would drop structure + vision).
- **`netlify/functions/trigger-deploy.mts`** does the actual POST. **The Studio never learns the hook URL**, which is the whole point: the hook URL is a bearer credential worth 15 credits per use out of a 20-deploy monthly allowance, and it is currently *genuinely* secret — it lives only in Sanity's webhook config and the Netlify dashboard, and has never been committed to this public repo (verified across full git history). Putting it in the Studio would publish it, since the Studio's JS bundle is served openly even though its content needs a login.
- **What the origin check does and doesn't do**: `Origin` is browser-set and unforgeable by another *webpage*, so it stops a malicious site triggering deploys through a visitor; it does nothing against curl. The cooldown is per-Lambda-instance, so it's a brake on double-clicks and retry loops, not a lock. **Real containment: the credential never leaves the server**, so abuse is stopped by deleting/renaming the function — no hook rotation, no Sanity reconfiguration. Next step if ever needed is a passphrase in the Studio's local storage, deliberately not built (one more thing for Kerry to lose, for little gain).
- ~~**Two prerequisites before this works.**~~ **Both met — verified 2026-08-15, the button should already work.** (1) `NETLIFY_BUILD_HOOK_URL` is set in Netlify (confirmed by the user; it is *not* in the local `.env`, so the button fails with a readable message under `netlify dev` — that is local only). (2) The function is live on `main`: `GET https://souper-troopers.netlify.app/.netlify/functions/trigger-deploy` returns `405 {"error":"Use POST."}` and an `OPTIONS` preflight from `https://souper-troopers.sanity.studio` returns 204 with the matching `Access-Control-Allow-Origin`. The hosted Studio also has the tool — the Studio deploy at 2026-08-12T12:54Z ran on `main` with `efa4eb1` already an ancestor.
  - **To confirm end to end, someone has to press it, and that costs a real 15-credit production deploy.** Worth spending one before handing it to Kerry; don't probe it with a POST casually. A GET is the safe liveness check. `TRIGGER_URL` in `PublishTool.tsx` is the `netlify.app` preview host and needs updating at launch with the other domain items.
- **Gotcha — `@sanity/icons` v5 moved to per-icon subpaths**: `import {RocketIcon} from '@sanity/icons/Rocket'`, not from the package root. The root barrel is now a lazy registry that no longer re-exports the components, while its `.d.ts` still declares every name — so a root import **typechecks cleanly and then fails the build** with "Missing export". `@sanity/ui` and `@sanity/icons` are now explicit `studio/` dependencies rather than relying on hoisting, since CI runs `npm ci`.

## Shop discoverability (built 2026-08-11)
Context: Kerry bought a Shmiley domain hoping to make the products more findable by search engines and LLMs. **The second domain was the wrong lever** — indexability is a property of pages, not hostnames, and splitting the catalogue onto a brand-new domain would have meant duplicate content plus zero accumulated authority. What was actually missing was on this site, so it got built here:

- **Per-product pages** — `src/pages/shop/[category]/[item].astro` → `/shop/worry-dolls/african-worry-doll-madiba`. Before this, 11 items shared 3 category URLs, so no individual product could be ranked, linked or cited. Category pages (`[slug].astro`) are unchanged as the parent listing.
  - **Only `displayMode === "items"` categories get child pages.** An `attributes` category (currently just Coffee) is one product sold in variants, so its category page *is* its product page — it carries a `Product` with one `Offer` per `attributeVariant` instead. Don't "fix" the missing `/shop/coffee/<item>` routes; there are deliberately none.
- **`Product` + `Offer` + `BreadcrumbList` JSON-LD**, emitted via a new optional `jsonLd` prop on `Layout.astro` (an array of schema.org blocks, rendered as extra `<script type="application/ld+json">` tags alongside the site-wide `NGO` one). `Layout` also gained `ogType` and `ogImage` props so a shared product link previews the actual product photo.
  - **`brand` and `seller` are both "Shmiley"** (decided 2026-08-11). Shmiley (Pty) Ltd is factually the trading entity regardless of how Kerry answers the domain question, and naming it consistently starts building the Shmiley entity association now — which is exactly what carries over if a standalone storefront is ever built. Change in one place if that decision reverses.
  - **Trailing slashes in structured-data URLs must match Astro's canonical/sitemap URLs** (which have them). Structured data disagreeing with the `<link rel="canonical">` on the same page reads as two URLs for one product. Both product and category pages build these explicitly — don't drop the trailing slash.
- **`shopItem` schema gained `slug`, `details` and `soldOut`** (`studio/schemaTypes/shopItem.ts`).
  - **`slug` is deliberately NOT required**, and `src/lib/sanity.ts` falls back to a `slugify(name)` at build time. The 11 items migrated from WooCommerce predate the field, so without the fallback every one of them would have had no product page until someone hand-generated slugs in the Studio — this avoided needing any Sanity write/migration at all. Trade-off: renaming an unslugged item silently changes its URL. The schema field description nudges Kerry to set an explicit slug once a product is out in the world. **The generated slugs are long** (`gift-tag-india-harris-pack-of-5`) because they come from the full product names — fine, but worth tidying by hand in Sanity before launch.
  - `soldOut` is a manual toggle, not inventory tracking (still deliberately absent — see `docs/shop-checkout-decision.md`). It hides Add to cart and flips `availability` to `OutOfStock`.
- **Product photos — the two gift tags are fixed (2026-08-15), the rest are not.** `Gift Tag - India Harris (pack of 5)` and `Gift Tag - Hans Moolman (pack of 3)` now carry 1800×1800 crops of the real originals, replacing 600×203 and 600×166 scrapes that were being stretched to ~3× and ~2.5×. Three things deliberately left alone:
  - **The coffee.** `photo-output_0` is the *same shot* as the current 600×600 category image at 3840×3840 — but it carries a **Souper Troopers watermark** and a studio background, where the current one is a clean cutout on white. That's a trade, not an upgrade, so it's the client's call. Asked on the RFC page.
  - ~~**The `gift-tags` category tile is still 600×166**~~ **Fixed 2026-09-24** - see "The Worry Dolls, by variation". Original note: and the shop landing page asks for `width(500).height(375).fit("crop")` — so it is upscaled ~2.3× *and* centre-cropped to an arbitrary middle slice of what is actually a lay-flat of six tags. No single new photo reproduces that composition, so fixing it means either choosing one pack shot to stand for the category or rebuilding the lay-flat. Both are design decisions, not swaps.
  - **The `worry-dolls` category tile (600×364)**, for the same reason.
- **Still outstanding — real product descriptions, now 1 of 12 in.** Shan sent a full African Worry Dolls description on 2026-08-15; it's live on the `productCategory` for `worry-dolls` (three Portable Text paragraphs, near-verbatim — only the repeated `African Worry Dolls™` opener was dropped, since the page heading already says it, and with it the question of whether the site should assert a ™). **Left at category level, not copied onto the 9 dolls**: it describes the product line, and duplicating identical text across 9 pages is what search engines treat as thin content. Each doll still needs a line or two on what makes *that* one different, and the coffee and the two gift tags still have nothing at all. `details` remains empty on every item, so most `Product` blocks still ship without a `description`. Blocked on the client, not on code.

## Core-site discoverability (built 2026-08-12)
Prompted by the user searching "homeless charities cape town" and finding the *existing* site nowhere. The shop work above had covered products; the mission side had never been looked at. Audit found the site said "homeless"/"homelessness" **three times in total** — twice mid-paragraph in `about.astro`, once in product boilerplate — and in zero titles, descriptions or `<h1>`s. Every `title=` was the nav label ("Our Work", "Who We Are", "Get Involved"). Nobody searches those, so there was nothing for Google to match.

- **Titles/descriptions rewritten** on `index`, `about`, `our-work`, `get-involved`, `donate`, `contact`, `shop/index` from nav labels to descriptive, query-shaped ones. **`Layout.astro` appends `" - Souper Troopers"` (18 chars)** to every title, so the per-page part must stay ≈40 chars or the whole thing truncates in results — don't add the org name again in a page's own title. Two rules learned by getting them wrong (corrected 2026-08-12):
  - **Keep ` - ` out of a page's own title.** The suffix already supplies one separator, so a title carrying its own produced three flat segments — `Donate - support our work in Cape Town - Souper Troopers`. Commas are fine; a second dash is not.
  - **The homepage is brand-first and passes `rawTitle`**, which skips the suffix entirely. `Souper Troopers - homelessness charity in Cape Town`, not the reverse. A front door should be identified by its name before its category — the automatic suffix can only ever produce "descriptor - Brand", which reads like a directory entry, and for an organisation whose framing is "we are all human" it puts the label ahead of the identity. No real SEO cost: the whole title is read either way, and Google frequently rewrites homepage titles regardless. Every other page reads correctly with the brand last.
- **`NGO` JSON-LD gained `areaServed`, a structured `PostalAddress`, and `sameAs`** (the five footer social URLs, reusing the existing `socialLinks` array). Without these nothing told Google this is a *Cape Town* entity. `description` was the brand tagline ("We are all human…"), which never says what the org does or where — now a factual summary. **`addressLocality`/`addressRegion`/`addressCountry` are hardcoded constants**, since Sanity's `address` is one flat string; a trailing `, Cape Town` is regex-stripped off `streetAddress` so the city isn't stated twice. If the org ever moves city, those constants need changing alongside the Sanity value.
- **`<h1>`s deliberately left alone.** Titles and descriptions are invisible to visitors, so they're safe to change unilaterally; an `<h1>` is Kerry's visible copy and it matches the nav label, which is coherent UX. Changing those is a proposal, not a fix.
- **The "homeless" vs "people experiencing homelessness" tension is real and is Kerry's call.** The dignified phrasing is what the site uses and is almost certainly deliberate; it's also close to unsearched. Resolved *provisionally* as: her language in on-page copy, the plainer word in `<title>`/`<meta description>` only. Applied, and flagged on `request-for-comment` for her to veto — don't treat it as settled.
- **Not the website, and probably the bigger lever: Google Business Profile.** "homeless charities cape town" is a local-pack + listicle query; the map block comes from GBP, not from any site, so no amount of work in this repo can win it. **`docs/google-business-profile.md` holds the full prepared listing content** — exact NAP, categories, a 726-char description, hours, photo list. The **Kerry-facing version is a real page on the site**, `/google-listing` (`src/pages/google-listing.astro`), linked from the Google-listing question on `/request-for-comment` — chosen over a standalone artifact so the walkthrough is versioned with the project and needs no separate sharing step. Keep it in sync with the doc; opening hours are imported and the character count is measured at build time, but the address, categories and description text are duplicated across the two. Claiming/verifying it is not codeable (needs a Google login and postcard/phone/video verification) and must be done on an *organisation* Google account, not a volunteer's personal Gmail — same ownership reasoning as the account checklist. Existence/ownership unknown; asked on the RFC page.
- ~~**There is no phone number for Souper Troopers anywhere**~~ — **answered 2026-08-15 by Shan: there is no direct line, email only.** Offering "email-only is fine" as a valid answer rather than presuming an oversight is what got it answered in one line. The GBP phone field now reads "leave it blank" rather than sitting empty and unexplained, with a warning not to substitute a personal mobile — the obvious way someone fills that box under pressure, and whatever goes in it is public and permanent. Stop treating it as a gap.
- **Address constants now live in `src/lib/address.ts`, not inline in `Layout.astro`** (moved 2026-08-15, when Shan confirmed the postal code as **7925** for 66 Newmarket Street specifically, not just for Woodstock generally). Same rationale as `opening-hours.ts`: the visible address, the `PostalAddress` in the NGO structured data, and the Google listing all have to agree, so they derive from one file rather than being written down three times. Two things it encodes that aren't obvious:
  - **The postal code is deliberately NOT in Sanity's `siteSettings.address`.** That string has a trailing `, Cape Town` stripped off before it becomes `streetAddress` (the locality is asserted separately, and stating the city twice in one address is wrong). Appending the code to the Sanity value would stop the string ending in `Cape Town`, the regex would silently stop matching, and `streetAddress` would quietly start including both the city *and* the code. `displayAddress()` appends it at render time instead, so Kerry can rewrite the street line freely without knowing any of that.
  - **`contact.astro` used to hardcode its own copy of the address**, duplicating the Sanity value; it now reads `getSiteSettings()` like the footer does. That page is the likeliest one for Google to read the address off, so it was the worst place on the site for a duplicate free to drift.
- **Opening hours now have one source: `src/lib/opening-hours.ts`.** The contact page's visible `<dl>` and the `openingHoursSpecification` in `Layout.astro`'s NGO block both derive from the same 24-hour values (display strings are *formatted*, not written twice) — structured data contradicting visible copy is worse than omitting it. The hours match the live old site exactly. **⚠ Visits are by appointment, not drop-in**, and schema.org can't express that on `OpeningHoursSpecification`; the qualifier lives in visible contact-page copy and as GBP's "by appointment only" attribute. Don't publish these hours anywhere that can't carry that caveat.
- **Still outstanding:** no intent-matched pages exist for the highest-volume asks (donate goods, volunteer, corporate/CSI partnership — the last is buried inside `get-involved` and is likely the least contested, highest-value intent). Blocked on Kerry's answer about which audience comes first.

## RFC page: how replies are recorded (built 2026-08-15, first batch from Shan)
Shan (social media manager) answered 12 of the 21 questions by email while Kerry was on leave. The page previously had a binary `answered?: boolean`, which couldn't express the state most of those replies were actually in — **a reply is not the same thing as a decision**, and several of them are Kerry's call, not Shan's.

- **Each question carries an optional `answers: Answer[]`** — `{ from, on, text?, outcome?, followUp?, respondedOn? }`, merged into the thread as dated timeline entries. `from` is load-bearing rather than decorative, since two people reply at different times.
  - ⚠ **A list, not one object — changed 2026-08-27**, when Shan's second batch replied again to seven questions that already carried a reply. Overwriting would have discarded both the August answer and our response to it, which is most of what this page is *for*. **Only the last entry decides status**; an earlier `followUp` is history, not an open loop.
  - ⚠ **`text` is optional, and omitting it is now the normal case.** It exists for replies that arrived **by email** and would otherwise not appear at all. A reply posted *in the thread* is already live in Netlify Blobs and renders in the same timeline, so restating it here shows the reader the same words twice, in two places, with two dates. Record `from`/`on` (which is what the status chip reads) and let the comment speak.
  - **`respondedOn` per answer**, because `RESPONDED_ON` is a single constant pinned to the first batch's reply date. Omit it and our response to a later reply gets dated 15 August.
- **`answered` was deleted; settled is derived** — `isSettled(q) = last answer exists && !last.followUp`. A hand-set boolean sitting next to a `followUp` is one edit away from marking a question closed while the page visibly still asks for something, and that contradiction would show up on the client's own page rather than in a log. **Add a `followUp` to reopen; remove it to close.** There is no other switch.
- **Three status chips, not two**: grey "Awaiting your answer", amber "<name> replied", green "Answered". Amber is already this page's "in motion, not finished" colour (the Test-mode chip, the question numbers); green must stay reserved for done.
- **The copy-to-clipboard email carries replies into it**, quoted, with `What we did` / `Still open` beneath. Settled questions still drop out entirely but **keep their page numbers** — the existing numbering-stability rule is unchanged and is why answered questions are greyed rather than removed. Without the quoting, the email would re-ask Kerry something Shan already answered as if nobody had read it.
- **Second batch, 2026-08-25 — Shan answered 16 questions in the threads** (found 2026-08-27; nothing notifies, so they sat unread for two days — read them with `netlify blobs:list rfc-comments` / `blobs:get`). Three were closed outright (payment details current; donation quick-picks — "let them put in own amount"; permission to approach charity-list sites). Outstanding went 23 → 20. Three of the replies **ask us a question back**, answered via `followUp` rather than as live comments — see the note on `text` above, and because `comments.mts` deliberately derives the author from the signed-in login, so writing to the store directly would forge one.
  - ⚠ **q19, consent to name people, must not be read as settled.** The reply is *"we cannot not use their name publicly"* — a double negative that parses both ways, on the one decision that is hardest to undo. Recorded as "assuming names cannot be used, publishing nothing until confirmed", which is also the safe reading.
  - **Two facts from that batch contradicted the site.** MySchool no longer exists (Woolworths merged it into **MyDifference** and stopped accepting MySchool cards on 30 June 2026) — `get-involved.astro` was still saying "Swipe your MySchool card", now fixed. And **Yoco is what people actually pay with**, alongside EFT, while Yoco appears nowhere in `src/` — the card option on the donate page goes through PayFast. Still open.
  - **Two new questions came out of the batch, `q26` and `q27`** (added 2026-08-27, appended to the end of their groups so nothing Shan answered against renumbered). `q26` asks for **read-only Drive access** — Shan has put material there three times (product photos, Press folder, coffee background) assuming we can fetch it, and we cannot, so every handoff stalls until someone copies files across; it had been *stated* twice in follow-ups but never actually *asked*. `q27` asks whether the **PayFast account is still actively used**, which `q8` does not settle: that confirmed the details on the donate page are correct, not that the rail is live. It matters because **the shop's checkout is PayFast** and Shan's answer to `q12` was "YOCO and EFT" — a dormant merchant account would surface in the week the shop is switched on. Moving the shop to Yoco would be a checkout rebuild, not a setting.
  - **Shan's nine doll names don't match the shop's**: "General" where Sanity says **Madiba**, "Literacy" where it says **Literary**. Asked, not guessed.
- **Of the first batch, only 2 of the 12 were closed outright** (the postal code, and "ask EF Ogle for the photos" — Shan's answer was that she *is* EF Ogle). Everything else kept a `followUp`, deliberately: Shmiley's "own look" has a real cost attached and is Kerry's; the "homeless" wording is about how the org describes the people it serves; and the consent-form answer needs the form actually read before anyone is named on a permanent, name-searchable public page. **Don't close these by treating a reply as sign-off** — that was the explicit instruction from the user, and it's the reason the middle state exists at all.

## Optimising for LLMs / answer engines (built 2026-08-23)
Prompted by the user asking how one actually optimises a site like this for LLMs. The short version, because it is the thing most easily got wrong: **there is no separate "LLM channel"**. There are two routes into an assistant's answer and only one is addressable.

- **Training data** — slow, opaque, already fixed for any model shipping now. Nothing done this month affects it.
- **Retrieval at answer time** — the assistant runs a search, fetches the top few pages and writes from what it reads. This is effectively the whole addressable surface, which means most of this work *is* ordinary SEO. What differs is that a model extracts **claims**, not pages.

Four rules follow, and they drove everything below:
1. **Every paragraph must survive being extracted alone.** Retrieval hands a model a ~200-word slice with no title attached, so a paragraph opening "We've supported over 400 people since then" cannot be attributed and will not be cited. Load-bearing paragraphs repeat the organisation and the city. It reads slightly redundant to a human; it is what makes the sentence quotable.
2. **Match the words in the question, not in the values statement.** Same finding as "Core-site discoverability" above, generalised — the retrieval step is a text match against the user's phrasing.
3. **Literal question headings, with the answer in the first sentence beneath.** Models overwhelmingly cite the paragraph directly under a matching heading.
4. **One fact, one source.** A model finding two addresses hedges or picks wrong and nothing reports it. This is why `src/lib/address.ts` and `src/lib/opening-hours.ts` exist, and the same reasoning now extends off-site.

**What was built:** two intent pages (`/get-involved/donate-goods/`, `/get-involved/corporate-partnership/`), FAQ blocks on `/contact` and `/donate`, `FAQPage` + `BreadcrumbList` structured data, `llms.txt` updated, and AI-crawler rules staged in `robots.txt` for launch.

### The parent/child rule: elaborate, never duplicate
`/get-involved` was **kept whole and deliberately not hollowed out** — its photo grid, its four-card corporate summary and the Sanity-driven B-BBEE scorecard all stay. The child pages carry what the parent has no room for: where, when, how it is arranged, and the questions people actually ask.

- **Where a fact must appear on both, it appears in a different *shape* on each.** The B-BBEE benefits are a scannable grid on the parent and a prose answer to "does supporting you count on our scorecard?" on the child. Identical copy on both would be thin content — the same reasoning already recorded for keeping the African Worry Dolls description at category level rather than on all nine dolls.
- **Anchors and existing links were left working.** The parent's top action cards still point at `#goods`; each section gained a `.section-more` link *onward* to its page rather than being redirected. The change adds a route, it doesn't reroute one.
- ⚠ **The volunteer page was deliberately NOT built.** Its entire available content is "Give time or share a skill", and a thin page indexed as the site's answer to "volunteer Cape Town homeless" is worse than no page — it gets found, it disappoints, and then it is the answer that keeps being shown. Blocked on question `q22`; it is a quick build once that lands.

### Answers may only restate facts the site already asserts
`src/lib/faq.ts` carries this as a comment and it is the rule that keeps these pages honest: **an FAQ restates, it never introduces.** Anything that needed a fact we did not have became an RFC question instead of a plausible-sounding sentence. Four inferred lines were caught and rewritten on the first pass (what cleaning products are used for, what household goods are for, toiletries as "care packs", and what happens to a donation) — all read fine and none was sourced.
- The one genuinely new-to-the-site statement is **"Souper Troopers is not a shelter"**, on `/contact`. It was already in `llms.txt` as an instruction to answer engines, which meant the site was telling machines something **no page told a human** and nothing a search engine indexed. It is the most likely thing for someone to get wrong about this organisation, so it now leads the contact FAQ.
- **Deliberately no rand amounts against outcomes** in the donate FAQ ("R150 buys transport"), since whether donations are earmarked or pooled is still open — see the shelved suggested-amounts item above.

### Components added
- **`src/components/Breadcrumbs.astro` + `src/lib/breadcrumbs.ts`** — one `Crumb[]` feeds both the visible `<nav>` and the `BreadcrumbList` JSON-LD, so they cannot disagree. `path` **must carry a trailing slash** to match Astro's canonical/sitemap URLs. `shop/[category]/[item].astro` was refactored onto this (it had the only copy); a side effect is that its trail's hrefs now carry trailing slashes too, which removes a redirect hop.
- **`src/components/Faq.astro` + `src/lib/faq.ts`** — one `FaqItem[]` feeds the visible `<dl>` and `FAQPage`. **The structured data buys nothing in a search listing** — Google retired FAQ rich results for most sites — so the value is entirely the visible question text; do not "optimise" by moving answers into the schema block only.
  - ~~**Not a `<details>` accordion**: answers are two sentences, and hiding them costs both the extraction and the scan.~~ **Revised 2026-09-13: an opt-in `collapsible` prop, used on `/contact` first.** Half of the original reasoning was wrong: a closed `<details>` is still in the HTML, so extraction costs nothing — Google indexes it at full weight and the `FAQPage` data is identical in both modes. The scan argument inverts once you ask who reads an FAQ: someone with a question, looking for *theirs*, which the questions alone serve better. That is the cards rule below applied to an FAQ. The real cost is the top-to-bottom reader, who pays a click per answer. Opt-in so each page moves deliberately; Donate and the three Get Involved child pages followed on 2026-09-14 (the repetition pass - their answers sat visibly under body copy saying the same thing), so every FAQ on the site now collapses.
    - **`oneAtATime` (26 September, Contact only so far)**: one answer open at a time, via the
      browser's exclusive accordion - a shared `name` on each `<details>` (unique per FAQ instance so
      two FAQs on a page don't interact). No script; Chrome, Safari 17.2+ and Firefox 130+ support it,
      older browsers just allow several open. Verified by clicking: opening one closes the other.
    - **Open and close animate (26 September, every collapsible FAQ)**: `::details-content` eases
      `block-size` 0 → auto with `interpolate-size: allow-keywords`, 0.3s. Chrome/Edge animate; browsers
      without those features open instantly. Off under reduced motion. Measured: opening grows
      59 → 202px over ~300ms; switching closes one as the other opens.
    - **The question stays ink; the chevron is teal-dark.** Four teal underlined questions would read as four links elsewhere. The chevron carries the colour affordance and is visible without hover.
    - A `<details>` cannot live inside a `<dl>`, so collapsible mode renders a `<div>` of `<details>` rather than wrapping the existing markup.
  - **The component is alignment-neutral** (`max-width`, no auto margin) because `.section-intro` is left-aligned by default. Alignment is the page's call — a centred list under a left-aligned heading was the first thing a screenshot caught. (`/contact` centres the FAQ in a `.faq-column` with its heading inside the same box, so the two share a left edge. The earlier 480px intro box plus a `.faq-centred` wrapper had the heading starting 124px right of its own list.)

### Gotchas found doing this
- ⚠ **A literal `&` in an Astro attribute, never `&amp;`.** An attribute value is a plain string, so an entity written there is escaped a second time and reaches the browser tab as `&amp;`. Shipped and caught only by reading the rendered `<title>`.
- ⚠ **`AddressLink` renders a copy button after the text, so it cannot sit mid-sentence** — a sentence continuing past it reads "…Cape Town, 7925 ⧉ . Clothing…". Give it its own paragraph, which is what `/contact` already did.
- **`.grid-2` is `auto-fit minmax(280px, 1fr)`, which fits *three* tracks at 1280px** — so exactly four cards render 3+1 with one stranded. Pinned to two columns above 901px, the same fix `.action-grid` already uses. This is the `auto-fit` family of bugs `.grid-fill` exists for; check any grid whose item count is fixed and small.
- **`manager@` vs `kerry@` for partnership enquiries is an existing contradiction, not one this introduced.** `/get-involved` and `siteSettings.email` say `manager@`; the contact page's directory routes "Programme & partnerships" to `kerry@`. The new page follows the parent rather than inventing a third answer. **Unresolved — the client has to pick one**, and it is a one-line change in each place.

### What is still outstanding, and it is mostly not code
Ranked when this was written: product descriptions (11 of 12 items still have none), the volunteer page's content, the Google Business Profile, and **off-site listings** — which is the highest-ceiling item and involves no code at all. A model asked to recommend a charity retrieves a page that *ranks* charities; an organisation's own site is the least trusted source for a claim about itself. Wikidata, SA giving/volunteering directories and listicle inclusion are what move that, and two RFC questions (`q23`, `q25`) exist to unblock it. **Wikidata was deliberately not created** — it is a permanent public record about the client's organisation, so it needs their go-ahead rather than being a tidy-up we do quietly.

## `llms.txt` is generated, not a static file (changed 2026-08-15)
Lives at **`src/pages/llms.txt.ts`**, an Astro endpoint, not `public/llms.txt`. It began as a static file and had silently gone stale in exactly the way static files do: it listed **7 pages when the site had 21**, and named **none of the 11 products** — so the file whose entire job is to tell an answer engine what's on the site was actively contradicting it, and had been since the per-product pages landed. Everything is now derived from the same Sanity queries the pages render from.

- **It says "homelessness" plainly, and that's the point.** The old version described "helping people move from crisis to dignity" and never used the word once — the identical gap found in the page titles and meta descriptions (see "Core-site discoverability"). A model asked "which charities help homeless people in Cape Town" has to be able to match on the word people actually use. The file also *instructs* agents to use "people experiencing homelessness" when quoting, so the plain word is machine input while the dignified phrasing stays the organisation's voice.
- It carries the shop with **live prices and sold-out status**, the press mentions with URLs, opening hours with the by-appointment caveat, and the "no phone, email only" fact — so an agent can't invent a phone number.
- **Don't move it back to `public/`.** The whole reason it exists in `src/pages/` is that a hand-maintained inventory of a Sanity-driven site cannot stay true.
- ⚠ Its last line is a pre-launch note and is **on the launch checklist**; it is the third copy of that statement and the only one that isn't a flag.

## The internal pages are behind HTTP Basic auth (added 2026-08-15)
`netlify/edge-functions/status-auth.ts` gates **`/request-for-comment` and `/api/comments` only**. Username `souper`, password from `STATUS_PASSWORD` (Netlify env var, and `.env` for local `netlify dev`).

- **`/google-listing` and `/shmiley-decision` are deliberately outside it** (narrowed 2026-08-15). Both are read-only reference write-ups with **no input of any kind**, so the spam argument that motivated the auth doesn't reach them; the listing text is written to be pasted into a public Google profile, and the Shmiley comparison is internal but unremarkable. They keep `noindex`, sitemap exclusion and being unlinked publicly — the protection they had and the protection they need. A password on a reference page Kerry has to open from her phone is friction without a threat.
- **Two changes the same day destroyed the obscurity argument these pages had relied on.** A **"Status" link went into the site header on every page**, so the update page became one click from anyone opening the preview at all; and the page grew **open text boxes writing to a store**. Either alone would have been arguable; together they aren't.
- **An edge function, not Netlify's own password protection** — that is a **Pro-plan feature ($20/mo)**, the same wall the Studio Publish button exists to route around. An edge function is free on every plan and runs *before* the static file is served, so the HTML never reaches an unauthenticated visitor. A passphrase checked in client JavaScript could not manage that: the page would already have been delivered.
- **It fails closed if `STATUS_PASSWORD` is unset.** Locking everyone out is a one-minute fix; failing open would silently publish the thing it exists to protect.
- **A `pattern` regex, not a `path` list.** Astro serves these at `/request-for-comment/` **with** a trailing slash, and a literal path match on the slashless form would leave the real URL open — the redirect between the two is not somewhere to discover that. `/?$` covers both.
- **Two modes, and the second is an upgrade path rather than a rewrite.** `STATUS_PASSWORD` gives one shared password with username `souper`; `STATUS_USERS` (`kerry:pw1,shan:pw2,…`) gives per-person logins and **takes precedence**. Switching is an environment-variable change, no code change.
  - **Per-person logins make comment attribution authenticated rather than claimed.** The edge function forwards the signed-in name as `x-status-user` and **overwrites whatever arrived**, so a client cannot set it; `comments.mts` then prefers it over the picker. Verified: signed in as Shan, a request whose payload *and* header both claimed Kerry was still attributed to Shan.
  - **The "Commenting as" picker is gone, and per-person logins are now what makes commenting work at all** (2026-08-15, once `STATUS_USERS` was the only variable set). The dropdown had kept asking a signed-in person to name themselves, which reads as the login not having worked — and was worse than redundant, since the endpoint overrules the choice, so the control offered something it wouldn't honour.
    - **A static page cannot know who is reading it** — the HTML is built once and served identically to everyone. So the identity rides back on the bulk `GET /api/comments` the page already makes on load, as `you`. `identityKnown` is tracked separately from `signedInAs` because "we haven't asked yet" is not "you aren't signed in"; without it, a thread opened during that first round trip tells a signed-in reader to sign in.
    - **The author is no longer read from the request body at all.** It comes from `x-status-user` and nowhere else, so a comment cannot be attributed to anyone but whoever signed in, even with valid credentials. Under a shared password nobody is identified and **POST is refused** (401, "Sign in with your own login to comment") rather than falling back to a claim — the fallback existed for a mode that is no longer configured, and leaving it in only kept the weaker path open.
    - ⚠ **The edge function must `delete` the header, not just set it.** Under the shared password there is nothing to overwrite it *with*, so passing the request through untouched would hand the API a value the client chose — exactly what the header exists to prevent. It now sets-or-deletes unconditionally.
    - **There is deliberately no list of expected names in `comments.mts` any more.** The names are the usernames in `STATUS_USERS`, and the old `KNOWN_PEOPLE` set was a second copy that would have made adding a login for a new colleague silently leave them unable to comment. What remains is a length/charset bound on a malformed env var, not an authorisation check.
    - `src/lib/people.ts` and `src/components/MarkDone.svelte` were **deleted** with it — the picker was the last consumer of the first, and the second had been orphaned since "Mark as done" was removed (this file already claimed it was gone; it wasn't).
  - **Under a shared password the name is `Souper`, which identifies nobody.** Don't describe that mode as if it identified anyone — and note it now costs commenting entirely, so `STATUS_USERS` is the supported configuration rather than the upgrade.
  - **The function is not reachable at `/.netlify/functions/comments`** — verified against production, it 404s. Declaring a `path` in a v2 function's config *replaces* the default endpoint rather than adding to it, so the edge function is the only door. Worth re-checking if that config ever changes, since a second door past the auth would undo all of the above.
  - ⚠ **Putting the per-person list into `STATUS_PASSWORD` is the mistake that actually happened.** That variable holds *one literal password*, so `kerry:x,shan:y` became the password for username `souper` — unguessable, and the login just failed with no clue why. The function now detects two or more `name:password` pairs in `STATUS_PASSWORD`, reads them as `STATUS_USERS` anyway, and logs a warning telling you to rename the variable. A shared passphrase doesn't look like that by accident, so this is doing what was plainly meant rather than guessing.
  - **The 401 body is the diagnostic — read it before touching anything.** `Password required.` means no credentials were sent; `This area is not configured…` means neither env var is visible to the edge function; `Sorry, that didn't work…` means the variable **is** being read and the credentials simply don't match. That last one rules out env-var scope and deployment as causes, which is most of the search space.
  - **The failure names the expected username** (added 2026-08-15, after it cost a real half-hour). `souper` is hardcoded here and **this repo is public**, so stating it leaks nothing that isn't already published — and withholding it only ever costs the five people it exists for. The most likely login failure is someone typing their own name.
  - A wrong username is compared against an unmatchable value rather than short-circuiting, so it costs the same time as a wrong password and neither can be probed for the other.
- ⚠ **Changing the env var needs a production redeploy — confirmed the hard way 2026-08-15.** Netlify's docs imply runtime variables used by Functions and Edge Functions are read per-request and so apply immediately. **On this site they did not**: renaming `STATUS_PASSWORD` to `STATUS_USERS` had no effect until a deploy ran. Budget 15 credits for any change to these variables, and don't repeat the claim that it's instant. The function fails closed, so the first deploy after this lands returns 401 on all three pages until it is added under Site configuration → Environment variables.
- ⚠ **Gotcha found in testing: never share the link with credentials embedded** (`https://user:pass@host/…`). A relative `fetch` resolves against `document.baseURI`, and the browser then refuses to construct the request — *"Request cannot be constructed from a URL that includes credentials"* — so every comment thread silently fails to load while the page itself looks fine. `src/lib/comments.svelte.ts` builds its URL from `location.origin` (which excludes credentials) so this can't bite, but **send the plain URL and let the browser prompt**.

## RFC page: comment threads (built 2026-08-15)
Every question, guide and "choice" on `/request-for-comment` carries a thread, so the people with a login (the usernames in `STATUS_USERS`) answer in place instead of copying questions into an email. `netlify/functions/comments.mts` (`/api/comments`), `src/components/Comments.svelte`, shared client state in `src/lib/comments.svelte.ts`.

- **Stored in Netlify Blobs, and read *through the function*, not from the browser.** The obvious shortcut was Sanity — already here, already read tokenless, comments would even land in the weekly backup. That is exactly why it's wrong: the site reads Sanity **without a token**, so anything in `production` is world-readable to anyone who finds the project id, which sits in plain sight in the page's JS bundle. These threads discuss consent forms, people's stories and money. **A public read path would recreate the problem the store was chosen to avoid** — don't "simplify" reads to a direct client call.
- ~~**There is no authentication.** Anyone with the URL can post as any of the five, so this rests on the address not being guessed.~~ **Superseded the same day it was written** — the page went behind per-person Basic auth (see the section above) and the author is now taken from the login, so posting as somebody else is not possible. The page stays `noindex`, out of the sitemap and unlinked publicly, but that is no longer what is holding the door.
- **One request for all 32 threads, and getting there took two goes.** Batching by microtask was not enough: the threads are `client:visible`, so they hydrate one at a time as the reader scrolls and never share a tick — measured at one request *per thread*. The page now publishes every id on `window.__rfcCommentIds` and the first `register()` fetches the lot. ⚠ The early return must fire **while the bulk request is still in flight**, not merely after it resolves, or every thread hydrating during that window queues a second request for itself (measured: 4 requests instead of 1).
- **A thread is one blob, and that is a deliberate trade.** One blob *per comment* would make appends conflict-free — but `list()` in Netlify Blobs returns **keys only, never values**, so reading a thread would cost one `list` plus one `get` per comment. For this page's single bulk read of ~30 threads that is roughly **120 round trips instead of 30**. Appending instead uses a compare-and-swap (`onlyIfMatch` on the ETag we read) with a short retry, which is far cheaper than quadrupling every read.
  - ⚠ **The CAS cannot be tested locally, and requiring it breaks local development.** The Blobs emulator's `get` never sets an ETag header (see `get()` in `@netlify/blobs/dist/server.js` — it sets only the metadata header), so `getWithMetadata` returns `etag: undefined` under `netlify dev`. An earlier version treated a missing ETag as "the blob must be new" and used `onlyIfNew`, which made **every append after the first fail with 409** — verified, three sequential comments stored one. The code now falls back to an unconditional write when no ETag is available: last-write-wins locally, which is no worse than having no CAS, and the real guard is live in production where ETags exist.
- **Nothing is emailed when a comment arrives** (built, then removed the same day). The notification depended on a Netlify Forms notification address that was **never configured**, so it posted into the void while the code read as though it worked — worse than not having it, because it invited us to stop checking. Cost was never the reason: form submissions are **free and unlimited on credit-based plans** since April 2026, so don't reach for a quota argument if this comes up again.
  - **The trade is real and accepted: a comment is seen when somebody opens the page.** During an active review that's fine; if the page ever goes quiet for weeks while Kerry is answering it, that's the moment to restore this.
  - Restoring it is small: a `notify()` helper POSTing `form-name=new-comment` to the site root, the hidden `<form name="new-comment">` back in the page, and a notification address in the dashboard. It was working before it was removed — this is a deliberate simplification, not an unfinished feature.
- **Comment bodies render as text, never markup** — an unauthenticated endpoint must not be able to inject HTML, five trusted people or not.
- **No edit or delete.** Deleting one is a `netlify blobs:delete` away for us; an undo control is one more thing to get wrong on a thread five people can simply reply to.
- Local dev writes to `.netlify/blobs-serve/`, which is gitignored — **test comments never reach production**. The reverse is equally true and is the part that misleads: production comments are not visible locally either, so `netlify dev` shows the page with none of the real conversation in it.
  - **`npm run dev:comments`** (`scripts/sync-comments.mjs`) copies the production threads down into the local store and clears local-only keys, so a local preview matches what Kerry and Shan see. It **only ever writes inside `.netlify/blobs-serve/`** — there is deliberately no path in it that writes to production. `--keep-local` skips the clean-up.
  - **This became necessary on 2026-08-27**, when Shan's second batch was recorded on the page without copying the reply text in (see the `Answer.text` note above). A question can now show a "Shan replied - still open" chip whose reply exists only in production, which locally reads as a bug: the chip claims a reply and the thread under it is empty. The first run also cleared the fixtures left from building the feature — a fake `Kerry` comment on the Werksmans thread, plus `racetest`/`seqtest`/`dbg` keys.

⚠ **Comment thread ids are pinned, not positional (fixed 2026-08-23).** `Question.threadId` and the `threadId` on each entry in `deviations` are written down; they used to be computed as `q${i + 1}` / `choice-${i + 1}` from the item's index in `orderedQuestions`. That works right up until somebody inserts a question — at which point **every thread after it silently moves onto the wrong item**, so a reply about consent forms surfaces under a question about coffee, on the client's own page, with nothing anywhere to warn about it. Found while adding four questions, before it did damage.
- **The ids in the file are the keys already in the Netlify Blobs store**, so `q1`–`q21` and `choice-1`–`choice-9` are historical and must not be renumbered to tidy them up. New items take the next unused number **wherever they sit on the page** — the AI-crawler choice is `choice-10` while rendering ninth, which is the mechanism working.
- **The visible numbering is still positional and still renumbers freely.** That is cosmetic: numbers were only load-bearing for the copy-for-email button, which is gone. Do not conflate the two — the label is `${i + 1}`, the storage key is `threadId`.

**Each item reads as one dated timeline, not three differently-shaped boxes (restructured 2026-08-15).** The context we wrote, the reply that arrived by email, and our response to it are now *seeded timeline entries* merged with the live comments and sorted by date — so "Why we're asking" is simply Stephen on 09 Aug, Shan's email is Shan on 11 Aug, and what we did is Stephen on 15 Aug. A reader shouldn't have to work out which parts were typed into the page's source and which into the box at the bottom, because for following the discussion it doesn't matter.
- **Dates are real, not decorative.** `ASKED_ON` is 2026-08-09 (git says that's when the questions were written) and Shan's replies are 2026-08-11, corrected from a wrong 15 August that was simply the day they were processed.
- **`answer` survives as structured data even though it renders as prose** — `isSettled`, the status chip and every derived count still key off `answer.followUp`. Don't collapse it into a plain entries array or the page loses its notion of what's outstanding.
- **The whole thread collapses**, not just part of it. The question stays visible so the page still reads end to end as a list of what's being asked.
- **The copy-questions-for-email button is gone.** The page is the reply channel now; a second one fragments the record, which is the exact failure mode that argued against a half-channel in the first place.

**Status is an icon plus a word, not a coloured dot (changed 2026-08-15).** All three states used the same 5px circle in a different colour, which asks the reader to hold a colour key in their head and fails outright for anyone who can't separate the hues — the same reasoning that keeps every link on this site underlined. Now an **empty circle** (nothing said), a **speech bubble** (replied, unresolved) and a **tick in a circle** (resolved), drawn in `FeatureIcon.astro` so they share the page's one icon system rather than being three one-off SVGs.

**The comment box is always open inside a thread**, with no Reply button. Opening a thread is already the intent; a second click to reveal an empty textarea asked for that intent twice, and an empty box is the more familiar and inviting shape. The component lost a whole piece of state with it.

**The "Replying to all this" closing section is gone.** It explained a mechanism that is now visible on every item. The one line that wasn't self-evident — that nothing is emailed, so we read the threads as we work — moved up into the questions intro, which is where somebody would wonder about it.

**The separate "Guides" section was removed (2026-08-15), and shouldn't come back.** It existed for a fortnight because the two write-up pages were buried in the questions that raised them — but that was fixed properly instead, by moving each link *inside* its question's callout. The section then duplicated two links and, worse, **gave each write-up its own comment thread**, so the Shmiley discussion could happen in two places at once. One item, one thread. The Google listing question was reframed from an instruction ("Set up your Google business listing") to a yes/no ("Have you set up your Google Business Profile yet?"), which also restores the completion signal that "Mark as done" was built for — asking is the record.

**Why "Our choices" got threads rather than approve buttons** (asked 2026-08-15): that section has always said *nothing to do here unless you disagree*. Nine approve buttons would convert nine FYIs into nine chores — the opposite of its purpose, and the realistic outcome is all nine being ignored. A thread needs no button and stays silent unless somebody actually objects. **The guides deliberately have no "mark as done"**: the Google listing guide *is* question 21, which already has one, and two controls for one task means no way to tell which is current.

## RFC page: "Mark as done" — built and then removed the same day (2026-08-15)
Three questions briefly carried a Netlify-Forms-backed "Mark as done" button. **Removed once comment threads landed**, on the user's challenge: *is completion not something only we can appraise?* It is, and the reasoning is worth keeping so it isn't rebuilt.

- For "ask Werksmans" and "check the consent forms", what we need is the *outcome* — the verdict, the wording — not the fact that it was attempted. A tick saying "done" while we still lack the answer is a **false signal**, and worse than no signal.
- With threads in place, "I've set up the listing" is a comment: same place, more informative, one channel instead of two. The button had become a second, weaker way to say something the thread says better.
- It also duplicated state: the page's own settled/open status is ours to set from the replies, so a client-side tick could disagree with it and neither would be authoritative.

The Netlify form `task-done` and `src/components/MarkDone.svelte` are gone with it. `src/lib/people.ts` outlived it as the comment picker's name list, and went when that did (2026-08-15).

## Four fixes from the review of phases 1-3 (2026-09-25)
Not in the brief; asked for before the 30 September call.
- **Contact**: Visit us over "Follow the shop brands" on the left, Email us spanning both rows on the
  right - a flat `grid-template-areas` grid with rows `auto 1fr`, so any spare height goes to the
  shop card, never under Visit us's hours. Chosen over `align-self: start`, which would have moved
  the ~350px of empty card into empty page beside it. Measured at 1280: Visit us 0px spare, the
  columns 423 / 423. Phones keep DOM order (Visit, Email, Shop). Columns are `minmax(0, 1fr)` so a
  long email address can't widen one (the old wrapper's `min-width: 0`).
- **Our Work service cards**: `grid-auto-rows: 1fr` removed, so rows size to content, and Souper
  Squad's second sentence is behind a `.card-more` (words unchanged). Spare white under a card went
  from ~180px to at most 68px at 1280 - what remains is cards in one row matching each other.
- **Homepage "How to get involved"**: the two eyebrows ("Individuals & groups", "B-BBEE Level 1")
  are gone, so all three titles start at the same height (344px at 1280).
- **Corporate partnership hero**: the words ran across her face. A wide band scales the photo to the
  full width, so `object-position` can only move it vertically - so `PhotoHero` gained **`zoom`**
  (above 900px only): the photo is enlarged from its left edge, carrying the subject right. `zoom={1.7}`
  puts her face ~71% across, clear of the text at 1024, 1280 and 1440. The cost is softness (a
  1600px photo shown ~2,200px wide at 1280); the photo was already the brief's softest.
- Hero contrast re-run after: 1,123 lines, none failing. No sideways scroll at 390 or 1280.

## Get Involved has its own hero photo (2026-09-25)
The user noticed Get Involved and Our Work shared a banner (`support-conversation`, per the brief's
photo table). Get Involved, and by the brief's parent/child rule Volunteer and Donate goods, use
**`src/assets/images/volunteer-day.jpg`**: the Forvia company volunteer day at the Hub, a 2400px copy
of the Drive original `Content/Get involved/Companies/1-IMG_9839.jpg`. `center 40%`.
- **Replaced the same day**: the first pick, `stall-kerry.jpg` (Kerry at the doll and coffee stall),
  read as the shop rather than as getting involved, the user's call. That file was deleted as unused;
  it's in git history.
- Most people face away. The one visible face (a woman in profile) sits beside or above the words at
  1440, 1280, 1024 and 390 on the page hero and the band. **"FORVIA" shows on their backs**: a
  partner's name on the page, which fits the corporate route, but mention it if Forvia is ever no
  longer a partner.
- Contrast: 1,216 hero lines site-wide at 8 widths, none failing; worst body 4.98:1 on the Volunteer
  and Donate goods bands.

## Get Involved: two audience cards (2026-09-25)
Decided 25 September: the page was three text-on-photo blocks with one treatment (the hero and two
banners), so the hero stopped reading as the hero. The two audiences are now the site's photo-top card
- photo with no tint, then the title, "See how" (teal-dark, underlined, chevron), one line and the
route links, on white - side by side from 761px, stacked below.
- **The content opens full width beneath the pair, not inside its column.** A `<details>` body can't be
  placed outside its own box, so each card's `<details>` now holds only its `<summary>` (photo, title,
  cue); the content is a sibling region (`.gi-group-body`, `role="region"`, `aria-labelledby` the
  card's h2, `data-for` the details' id) shown by CSS `.gi-groups:has(#gi-…[open])`. No JavaScript
  is needed to open or close.
- **DOM order is card, content, card, content.** On a phone each card's content opens straight under
  it, and the outline stays h2 > h3. From 761px a grid puts both cards in row 1 and each region across
  rows 2 and 3; row spacing is margins, not `gap`, since a closed region still holds an empty row.
- **One open at a time (28 September)**: both `<details>` share `name="gi-audience"` (native exclusive
  accordion, as on the Contact FAQ). Verified at 390 and 1280, including `#fundraise` opening Individuals.
- **Anchors**: `#individuals`, `#businesses`, `#goods`, `#fundraise` are unchanged; the script opens the
  card named by the target's region `data-for` (as well as any ancestor `<details>`). Checked: each
  lands visible, just under the header.
- The banner tint CSS and the banner contrast check are gone - nothing on this page sits on a photo
  below the hero. The route links are always visible now (they used to hide while a banner was open).
- Page height with both closed: 1,297px at 1280 (two cards 518×529), 1,669px at 390.

## `q34` (domain): Shan and Kerry replied by WhatsApp (2026-09-25)
Recorded as `answers` with `text` (off-page replies). **Webtimes manages the website - and very likely
the email ("a better support structure for our website and emails") - and Kerry has logins**, which
she says Webtimes recently changed after someone tried to break in. Kerry has "no attachments to
Webtimes". Still open (`followUp`): whether Kerry's login is the website backend or the domain
registrar/DNS account, and whether Webtimes runs the email. **Advice given: keep email with Webtimes for
launch and change only the website's DNS records; move email as its own step later.** Once launched,
the old WordPress site can be switched off, which removes the thing being attacked. Nothing from the
screenshot beyond their words was recorded (it showed a phone number).

## `q29` rewritten: the board's decision and the logo file (2026-09-25)
`q29` asked "who should design a Humanity Hub logo, if the board agrees" - written before the 21 September
call, where Kerry framed it as "the Humanity Hub by Souper Troopers", said soupertroopers.org stays, and
the existing purple Hub logo (painted on the building) came up. Rewritten in place (same thread id) to ask
**what the board decided on 28 September** and **for that logo file**, and flagged "Needed before
launch": the header lockup is live, and a "no" from the board has to be reverted before the 30th. The
domain question itself is settled (21 September minutes) and not asked again.

## Photo consent: one blanket question, `q35` (2026-09-25)
The user asked whether any photo the client has given us can be used - the worry is consent. **Not
yet.** A scan of every landscape photo ≥2400px in the Drive (`Who we are`, `Get involved`,
`Extra/Images`, `Home` - 26 photos) found only two without recognisable people: the shop display
(already the shop's hero) and the yoga close-up. Everything else shows faces, mostly people at the Hub.
- **`q35` "May we use the photos you've given us?"** - flagged "Needed before launch" at the user's
  request (the flag is the page's only priority marker). One blanket yes, or "yes except these",
  instead of photo-by-photo asks. It names `IMG_9953` (`Extra/Images/Mix`, three people on the Hub
  couch) as the photo wanted for Who We Are, and says it also answers the photo part of `q33`.
  It refers to other questions **by title, not number** - the visible numbers are positional.
- Until it is answered: only photos with no recognisable faces, or staff (the rule `stall-kerry.jpg`
  and `partner-visit.jpg` already follow). `q19` covered names, not faces.
- **Who We Are** tried a mirrored yoga close-up (`440204b`) and the user found it a puzzling choice;
  reverted (`06f0c32`), so Who We Are shares the Hub exterior with Contact until `IMG_9953` is cleared.
  `IMG_9953` is 4032×3024 HEIC - convert with `sips` (sharp here lacks HEVC) when it is.

## Shan's replies of 25 September: photos, Our Work, and the Souper Squad
- **Photo consent is a blanket yes** (`q33` point 5) **with one hard exception** (`q35`): the man in
  the wheelchair in `IMG_9953` - something terrible happened to him on 24 September. **Never use that
  photo or any image of him.** Checked the same day: none of the site's 28 local photos shows him; the
  team headshots in Sanity can't be checked for a wheelchair, so ask Shan if in doubt. Before
  publishing any new Drive photo of people, rule him out first.
- **Our Work changes, made the same day** (wording approved by the user, posted on `q33` for Shan):
  Recovery support -> **Holistic support**, "Trauma counselling and wellness - yoga, art therapy and
  more."; Housing assistance -> **Family reunification**, "Reconnecting people with their families.",
  with Shan's photo at an Intercape coach (`services/family-reunification.jpg`, a 4:3 crop of a
  960×1280 WhatsApp image); the **Souper Squad card removed** - the project no longer exists. Six
  cards now: a plain 3-column grid (2 on tablets, 1 on phones), so the old 8-column offset for a
  stranded seventh card is gone. `housing.jpg` and `souper-squad.jpg` were deleted.
- **Three stock photos replaced with the client's own, the same day** (39 Drive photos reviewed; the
  man in `IMG_9953` recognised first and ruled out of every pick - blue beanie, grey beard):
  - **Who We Are hero**: `hub-workshop.jpg` (`Extra/Images/Mix/IMG_7419`, a workshop at the Hub).
    Laptops anchor it low (`position="center 78%"`) so every face sits above the words; **phones
    anchor bottom-right and scale the `<img>` 1.5x from that corner** (scoped CSS in `about.astro`,
    `!important` over PhotoHero's inline object-position), because the narrow crop always put a face
    under the heading. The scale is on the `<img>`; the parallax moves `.hero-bg`, so they compose.
    Contact keeps the Hub exterior, so the two pages no longer share a photo.
  - **Our Work, Employment & education**: `services/employment-skills.jpg` (`IMG_9873`, a volunteer
    at a laptop with a woman), replacing the stock lecture hall.
  - **Donate, "Course & skills training fees" tile**: `donation-funds/training.jpg` is now `IMG_7406`
    (a young man at a table), replacing stock.
  - Still stock, with no real equivalent in the Drive: Documentation (its Drive images are
    AI-generated), and Donate's transport and ID documents tiles.
- **A due-diligence pass over all 52 of Shan's non-shop photos, 25 September** (the user: use her
  folders as a guide, not a directive, but make sure nothing good was overlooked). 16 were already
  on the site. Four more went in, each checked at full size for the man from `IMG_9953` first:
  - **Donate, "Care packs" tile**: `donation-funds/care-packs.jpg` is now `Our Work/Essential
    needs/10-IMG_9779` (hands packing towels and toiletries, no faces), replacing stock tins.
  - **Homepage Humanity Hub pillar**: `hub-haircut.jpg` (`Extra/Images/Mix/IMG_7099.heic`, a haircut
    at the Hub), `center 35%`, replacing the building (which Contact's hero shows).
  - **Homepage CAST pillar**: `hub-lounge.jpg` (`Mix/IMG_0923.HEIC`, two people talking in the
    lounge), replacing `support-conversation`, which stays as Our Work's hero.
  - **Who We Are, the Humanity Hub section**: `hub-table-tennis.jpg` (`Who we are/The Humanity
    Hub/5-IMG_9931`), `object-position: center 12%` so his head stays in the 460px-high frame,
    replacing `dignity-moment.jpg` (#31), which is now unused on the site (the file stays; the
    share-card comment in `Layout.astro` refers to it).
  - **Held, the user's call**: `Our Work/Employment/IMG_3512` (someone filling in a form with a staff
    member) for the Documentation card and the ID documents tile - Documentation says something
    about the person pictured, so it waits until the user is comfortable; and two visitor photos
    (`Get involved/Individuals/IMG_1839`, `Mix/IMG_0641.heic`, Kerry with a visitor at the doll wall) until we
    know who they are. The eight goods tiles stay stock on purpose: they show items, not people.
  - ⚠ **Dev-server gotcha**: replacing an image with one of the same dimensions keeps the same
    `/_image` URL, so the browser shows the old one from cache. Fetch it fresh (curl) or use a new
    browser context before deciding the swap didn't work.
- ⚠ **The Squad is mentioned elsewhere** - the dolls' description in Sanity ("made by members of the
  Souper Squad"), Who We Are's "A business, not just a charity", Volunteer, Get Involved, Donate goods,
  Corporate partnership. `q38` ("Is the Souper Squad finished altogether?", flagged for launch) asks
  who makes the dolls now before any of that copy changes.
- **Video placement (agreed with the user 2026-09-25)**: no videos page or gallery - one short,
  click-to-play video per page, where it helps that visitor decide. Odette's story -> her Our Work
  story card and the homepage quote (`successStory.video`, already built); Anthony / CAST model ->
  Our Work beside the CAST steps; the African Worry Dolls film -> the Worry Dolls page; a 60-90s cut
  of the **Capital International Group** CSI film -> Corporate partnership; Brad's film -> the
  homepage hero. Full versions stay on YouTube. `q39` asks Shan to add us to the channel as
  **Editor** (never a password) and for consent per video, and to flag any footage of the man from
  `q35`.
  - **The CSI film** (`Extra/Videos/Capital International Group - CSI Partner.mov`, 7:06, 933MB) was
    mapped with frames every 8s (Swift/AVFoundation script - there is no ffmpeg here): partner
    interviews throughout (a man at an elephant painting, two men on a green sofa - "David Long" -
    and two women - "Jacqui Holliday"), a woman in lilac at 3:12-4:00, 4:48-4:56 and 6:16-6:40, and
    b-roll of food (0:08-0:32), the mural (1:04), football (2:32), a workshop (4:08) and a street
    walk (6:48-6:56). Without the audio we can't say which lines are strongest - that is Brad's call.
- Shan quotes the page's *visible* numbers, which shift when questions are added (she said "10, 19 and
  35"; the replies were in `q33` and `q35`). Refer her to questions by title.

## RFC page: "Needed before launch" (added 2026-09-25)
Shan said (via the user, 25 September) the client would ideally like the site live **by the end of
September** - the 30th, the day of the next review call. So the status page now marks what launch
depends on.
- **A flag, not a ranking** (`launch?: boolean` on `Question`): one question per item - can the site
  go live without this? Ours to set, theirs to overrule; unflagged means "can follow launch". It
  shows as a "Needed before launch" tag beside the status chip (ink on a light red tint with a red
  rule - words first; the red itself is only 4.0:1 on white) and **drops by itself once the question
  is settled**, so nothing needs clearing by hand. The intro counts the open ones and links each
  (`#ask-<threadId>`, ids on every card) - it replaced "Nothing urgent - take your time".
- Flagged: `q8`, `q27` (both already settled, so no tag shows), `q30` (Woolworths - if not approved
  in time, hide the lead-partner card at launch rather than wait), `q33` (the Worry Dolls details),
  and **new `q34`: who controls the soupertroopers.org domain, and who provides the email**. It had
  never been asked, and it is the biggest launch blocker: the org's email almost certainly runs on the
  same domain, and repointing it at Netlify without keeping the mail (MX) records stops email. The
  question asks for *who* holds the login, never the password, and says so.
- **Reviewed 2026-09-25 (the user asked for the flags to be current).** Rule applied: can the site
  go live without it? Now flagged and open: `q34` (domain), `q29` (the board's name decision - the
  header lockup is live), `q38` (Souper Squad - the site would describe something that has ended),
  and **`q40` (bracelets price, newly flagged - once the shop is live people buy at it)**. **`q30`
  (Woolworths) unflagged**: its own text already says the card is hidden at launch if Woolworths
  hasn't replied, so launch doesn't wait on it. **`q33` closed**: all four doll details were done and
  its last follow-up was only "say if you'd like the Our Work wording changed" (the Squad part moved
  to `q38`), so that text went into the answer's `outcome` rather than staying an open follow-up.
  Production threads checked first (`netlify blobs:list rfc-comments`): nothing newer than 25 Sept.
- `askedOn?: string` on `Question` dates a question's first timeline entry; without it every question
  reads as asked on `ASKED_ON` (9 August). Only `q34` sets it - **q26-q33 still show 9 August**, which
  is wrong but pre-existing.
- **Our own launch jobs are not on that page** (they aren't the client's): the "Before real launch"
  checklist above - noindex flag, robots.txt, the `llms.txt` last line, the Cloudflare token, the
  sitemap hostname, and the Safari / real-iPhone check - none done yet.

## RFC page: links to one question (28 September)
Each question has a copy-link button (`CopyButton`) beside its title, copying
`<site>/request-for-comment/#ask-<threadId>` (built from `Astro.site`, so it follows the domain at
launch). Arriving on such a link highlights the question (`.fk-ask:target`, amber) and opens its
thread, so our reasoning is in view. Use these when messaging Kerry or Shan: the DM points at the
question and the question does the asking (the user's preference). Found with it: the status page
scrolled sideways on phones (484px at 390) because a long "Kerry, Shan, Adrian, Brad and Hilton replied"
chip couldn't wrap - fixed with `max-width: 100%` on the chip and `minmax(0, 1fr)` on the question grid.
`q47` (newsletter): a footer sign-up plus a homepage band rather than Shan's pop-up. **Shan agreed on
28 September**, heading "Get news and updates"; she first sent a Mailchimp *admin* link (needs her
login), so the follow-up asks for the public Signup form URL.

## Newsletter sign-up (built and connected 28 September)
`src/components/NewsletterSignup.astro` (`variant="footer"` in `Layout.astro`, on one row with the
socials from 900px, left-aligned after a thin divider, on its own row below that; the field and button are **outlined**
(white-bordered field, teal-bordered Subscribe with a light grey label - a deliberate footer-only
exception to the filled `.btn-primary`, the user's call); the homepage `variant="band"` section was removed the
same day - it sat directly above the footer and repeated it, the user's call; the variant is kept) is a plain `<form>` posting to Mailchimp's `/subscribe/post` in a new tab -
no script, no Mailchimp code on our pages. **It is switched on by one constant**,
`NEWSLETTER_FORM_URL` in `src/lib/newsletter.ts`: paste the long
`https://<account>.us13.list-manage.com/subscribe?u=...&id=...` form (follow an eepurl.com short link
to get it); `newsletterForm()` derives the post URL and Mailchimp's `b_<u>_<id>` bot-trap field from
it. **Until then it renders in `astro dev` only** - verified absent from a production build - so an
unconnected form can never reach the live site. **Connected the same day** with Shan's
`eepurl.com/gMxb9j` (the short link 403s to curl without a browser user agent; with one it 301s to the
long form). Only email is required there; first/last name and a "Souper Mothers" group are optional.
`q47` closed. Still worth one real test sign-up from the live site by someone whose address may join
the list.

## RFC page: length, and why it isn't split into pages (2026-08-15)
It reached 7,900 words. Measured rather than eyeballed — `visible on load` is the number that matters, and it was **4,911 words (~25 min)**, of which **1,670 were the answer blocks added that same morning**. Those had ignored the page's own convention (context collapses, everything else doesn't) and put up to three permanent paragraphs on each of twelve questions. Now **2,459 visible (~12 min)**, 69% of the page collapsed.

**Splitting into separate pages was considered and rejected**, and the reasons are structural rather than aesthetic:
- The **copy-questions button** gathers every outstanding question into one email. Split pages either break that or need it duplicated per page.
- The **`beforeprint` handler** expands every `<details>` so Kerry can print or PDF the whole thing. Splitting breaks "print it all".
- **68% of the words are in the questions section alone**, so splitting still leaves one very long page — it moves the problem rather than solving it.
- It's a document sent as one link and read once or twice; navigation overhead is paid on every visit.

**Breadcrumbs were asked for specifically and are the wrong control.** They express a position in a *hierarchy*; these sections are siblings in one flat document, so they'd assert a tree that doesn't exist — and in the header they'd imply this internal page is part of the site's structure, which is what the amber nav link exists to deny. A sticky **table of contents** answers the actual question ("where am I, how much is left").

Three things to keep working:
- **`.fk-toc` counts are read off the same arrays the sections render**, so a number can't drift from its section.
- **Scroll-spy is scroll-position based, not an IntersectionObserver.** The sections are far taller than the viewport, so at any moment either several intersect or — inside the questions section — nothing enters or leaves for thousands of pixels and the observer stops firing. The threshold sits **24px below the two sticky bars**: `scroll-margin-top` deliberately leaves a gap, so without that tolerance an anchor jump lands just short of its own line and highlights the *previous* section. It was off by exactly that before the tolerance went in.
- ⚠ **The `beforeprint` selector must list every collapsible.** Screen reading and printing want opposite things here — the more the page collapses, the more a printout silently loses. It currently covers `.fk-ask-context, .fk-ask-more, .fk-live-disclosure`; add any new `<details>` at the same time. Verified by dispatching the event: 34 of 34 expand, and all re-collapse afterwards.

**RFC page: deliberately no "SEO section".** The page is organised by *what Kerry has to do* (tell / ask / justify), not by topic — see the comment above `questionGroups`. A topic section would cut across that, and search was already discussed in three places (the "Built to be found" card, the per-product card, the Shmiley question); a fourth invites contradiction. Instead: the "Built to be found" card was rewritten to stop overclaiming (it said the site "is set up properly for Google" — true of the plumbing, false of the wording, and Kerry would have discovered that herself in one search), three questions were added to existing groups, and a deviation explains why we never asked for a keyword list. **Both question counts on that page are now derived from `outstandingCount`** — the closing paragraph had "all sixteen" hardcoded and had already drifted.

## The share card — `og:image` (changed 2026-08-13)
Prompted by the user pasting a site link into WhatsApp: the preview showed a woman's scarf and chin, no face. The default `og:image` in `Layout.astro` was `dignity-moment.jpg`, a **2:3 portrait** photo being centre-cropped to a landscape card, so almost all of it was thrown away and what survived was the wrong part. **Any portrait source is wrong here** — share cards are landscape everywhere, so the choice is between cropping to nothing and picking a landscape photo. Now `mandela-mural.png` (the homepage hero, natively 2:1).

Three details worth not undoing:
- **`1260x630`, not `1200x630`.** The mural is exactly 2:1; 1.91:1 crops ~2.4% off each side, which is just enough to clip the **Souper Troopers badge painted at the right edge of the wall** — the one piece of branding in the frame. 1260x630 keeps the whole image and still clears Facebook's "at least 1200x630" floor in both dimensions. Consumers crop to their own shape at display time either way, so preserving the frame only ever helps.
- **`format: "jpeg"` is explicit.** Astro's default output is **webp**, which is what this was serving. WhatsApp renders webp (the old card proved it), but LinkedIn and X are unreliable with it, and a share card is the wrong place to bet on the scraper being modern. Verify at `dist/`, not at the source file — `grep -o 'og:image" content="[^"]*"' dist/index.html`.
- **Product pages override it** with the product photo via the `ogImage` prop (`shop/[category]/[item].astro`, `shop/[slug].astro`) — that's deliberate and should stay.

**Kerry hasn't chosen this image**, she's only had it applied. Asked on the RFC page ("The picture that shows up when a link is shared", in *Your call*), which also explains that it's one image for the whole site. If she names another, it needs to be landscape and ideally ~2:1. **Note this also outlives the hero-video question** — if a video replaces the homepage hero, the share card still needs a still image, and `mandela-mural.png` would have to stay in `src/assets/images/` for it.

## The favicon — the real brush ring, thickened (rebuilt 2026-08-15)
The tab icon was the full logo (two lines of brush lettering, "est 2014", the teal brush ring) scaled to 32px, where it rendered as an unreadable grey smudge. Now **the logo's own hand-lettered "S" and "T" inside the logo's own brush ring**, on a transparent background.

- **The brush ring works after all — it just needs dilating.** An intermediate version replaced it with a drawn circle, on the finding that the brush stroke breaks into disconnected specks below 32px. True, but the fix is thickening rather than replacement: a `MaxFilter(25)` over the extracted stroke fills the hairline breaks that disintegrate on downscale while keeping the irregular edge and the gaps, which a drawn circle loses entirely. **Don't substitute a geometric circle** — it costs the whole hand-drawn character for nothing.
- **Everything is lifted from `../souper-troopers-media/Branding/ST-primary-logo-COLOUR.png`, not typeset or drawn**: the ring is the teal mask, the letters are the "S" of SOUPER and the "T" of TROOPERS. Both letters are taken **as connected components, not as bounding-box crops** — a crop of the S also catches a slice of the neighbouring O, which shows up as an inexplicable thin vertical line down the S's right side. `scipy` isn't installed; a BFS flood fill over the numpy array does the labelling.
- Letters are **normalised to a common cap height** (on the logo's arc the top line is set larger, which reads as a mistake once two letters stand alone) and lightly **emboldened with a `MaxFilter`**, since brush strokes lose their thin joins first when downscaled. They sit at **0.50 of the canvas** — the monogram is near-square, so its *corners* reach the ring before its edges do; larger values visibly collided with the ring at 48px.
- **The background is transparent, which forces a dark-mode variant.** Ink letters on no background are a near-invisible black void against a dark browser tab strip — verified by compositing over `#202124`, not assumed. So `favicon-32-dark.png` / `favicon-512-dark.png` are identical but with white letters, selected via `media="(prefers-color-scheme: dark)"` on the `<link rel="icon">` tags in `Layout.astro`.
  - **`favicon.ico` is the exception and keeps an opaque white disc.** Browsers fetch `/favicon.ico` by convention even when link tags point elsewhere, so the one icon that can land on an unknown tab colour has to carry its own background. Don't "make it consistent" with the transparent PNGs.
  - **`apple-touch-icon.png` is full-bleed opaque white with an inset ring.** iOS applies its own squircle mask, so a circle in a transparent square floats undersized and transparency can render black.
- **The honest trade**: clearly more Souper Troopers at 32px and above, softer at 16px than a geometric mark would be. Acceptable because 16px only applies on standard-DPI displays — retina/HiDPI, which is most modern laptops and every phone, uses the 32px asset.
- Kerry hasn't chosen this, only had it applied — same pattern as the share card. It's on the RFC page under **"Choices worth knowing about"** rather than as a numbered question, deliberately: it's low-stakes and reversible, and a 22nd question would have renumbered the group Shan already answered against.

## `/shmiley-decision` — the third internal page (built 2026-08-15)
Same family as `/request-for-comment` and `/google-listing`: `noindex`, excluded from the sitemap in `astro.config.mjs`, written for Kerry and Shan. Linked from the Shmiley question on the RFC via its `link` field.

Exists because the RFC's per-question shape is a paragraph of context, which is the wrong container for a trade-off with ten dimensions — the argument had grown to the point of burying the question. Structure worth preserving:
- **It opens by splitting one question into two**, because they are routinely conflated: "should Shmiley look like its own brand?" (yes, no argument, costs design time once) and "should Shmiley live at its own address?" (the actual decision, the only one with recurring cost). Shan's "give Shmiley its own look" is ambiguous between them, which is why the page leads with the distinction rather than a recommendation.
- **The comparison table marks which column each row favours, and two of the ten favour splitting** — a clean retail brand aimed at non-donors, and full design freedom. `forA`/`forB` are *counted from the data*, not written down, so the tally can't drift from the table. **Don't quietly drop the rows that favour the split**; a comparison where every row agrees with the recommendation isn't one, and Kerry will spot it.
- **The strongest argument is the UX one, not cost** (raised by the user 2026-08-15, and it had been under-weighted): the shop is proof to a donor that the work creates jobs, and the work is why a shopper picks a R250 handmade doll over a cheaper one. Those sell each other only on the same site.
- **The redirect is unconditional, and the page says so explicitly.** It had been remembered as "redirect if they come from Google" — serving search engines something different from people is cloaking and is penalised, so it's called out rather than left as an appealing-sounding option.
- ⚠ **Keep this page, the RFC's Shmiley question, and the "Shmiley domain" item above in step.** The recommendation is stated in all three.

## Account setup checklist
Reasoning: if these accounts are created under the user's personal logins, the charity doesn't actually own its own site — a volunteer does, on their behalf. Creating them as org/team resources from the start avoids a painful migration later and gives Souper Troopers itself ultimate control.
- [x] **GitHub**: create a GitHub *Organization* (not a personal repo) — done, `souper-troopers/website`. Repo is public (made public 2026-08-08 — nothing sensitive in it, and Netlify's free tier can't deploy private org-owned repos or add team members without a paid plan, so public was the pragmatic choice).
- [ ] **Netlify billing — on the Personal plan since 2026-08-12, paid personally, and meant to be temporary. Revisit by 12 September 2026** (the first cycle boundary after the upgrade). The Free allowance (300 credits ≈ 20 production deploys/month) was genuinely exhausted during the launch build period — confirmed by the balance showing only the 30 operational credits Netlify grants to keep published sites online, so *not* the July/August 2026 stuck-credit bug that was hitting other Free teams with credits still showing. Personal is $9/mo for 1,000 credits (≈66 production deploys). **Deliberately Personal and not Pro:** Pro ($20) is only needed for Netlify *team members*, and the Studio Publish button removed that need entirely — see the section above. Two things to hold onto:
  - **This puts the user's personal card on the charity's infrastructure**, which is the exact pattern the rest of this checklist exists to prevent. A recurring $9 is small enough to be forgotten for years, and if the user steps away the card lapses and the team drops to Free with no warning, possibly mid-cycle. "Move billing to the org, or downgrade" needs to be an explicit decision on a date, not something that happens by not happening.
  - **Plan changes are asymmetric**: upgrades apply immediately *and reset the billing cycle*; downgrades wait for a cycle boundary, aren't prorated, and wipe unused credits when they land. Netlify's own docs disagree on whether that boundary is the next one or the one after, so budget roughly two months for a "one month" upgrade.
  - ~~Deliberately **not** mentioned on the `request-for-comment` page~~ — **reversed 2026-08-15 at the user's request; it is now on the page.** The original reasoning (that "hosting now costs $9/month" would read as a bill the charity had acquired) was sound about the *framing* and wrong about the *omission*: leaving it out entirely was a small silence on a page whose whole claim is that it doesn't hide things. It's handled as a tinted panel under the costs table rather than a table row, because a row could only say "$9/month" without the two facts that matter — **who pays it** (us, not Souper Troopers) and **when it stops** (when the build pace settles; ~20 publishes/month is the free ceiling and normal use is 4–5). Keep those two facts adjacent to the figure if this is ever reworded.
- [x] **Netlify**: deploying under a Team ("Souper Troopers"), not the user's personal account. Chose Netlify over Vercel because Vercel's free tier doesn't support Teams at all (Pro-only, ~$20/mo). Deployed to a temporary `*.netlify.app` URL — **not yet pointed at the real domain** (soupertroopers.org still serves the current live site until this redesign is approved).
- [ ] **Sanity**: deferred — creating a Sanity Organization requires payment details upfront, so we're starting under the user's personal account instead to avoid blocking schema/content work. Sanity supports transferring a project to an Organization later; **revisit this before real launch.**
- [x] **Payment processor — PayFast direct integration, fully built and verified end-to-end in production** (2026-08-09): corrected from Paystack (not Stripe/Snipcart — see "Stack" above) once we found the current live site already runs on a working PayFast merchant account via WooCommerce, and confirmed PayFast isn't tied to WooCommerce at all — it has its own general "Custom Integration" API. Reused the existing sandbox account directly, no new signup/FICA wait. Built cart (`src/lib/cart.svelte.ts`, `CartWidget.svelte`) plus two Netlify Functions (`create-payfast-payment`, `payfast-itn`). **Two real bugs found and fixed via actual sandbox transactions, not just code review**: (1) `phpUrlEncode` didn't match PHP's `urlencode()` for `!'()*~` — any item name with a parenthesis broke the signature; (2) the bigger one — the ITN's signature must be verified against PayFast's **raw POST body as received** (including empty fields like `custom_str1=`, `name_first=`), not a reconstruction from parsed fields, which silently dropped every empty field and broke verification every time regardless of fix (1). Confirmed working with a real completed sandbox purchase 2026-08-09 16:47 ("Gift Tag — India Harris (pack of 5)", R85.00) — `payfast-itn` logged "PayFast payment confirmed". Full history in `docs/shop-checkout-decision.md`.
- [x] **Visual mockup built for the decision** (2026-08-09): a Claude Artifact comparing "Current" (request-by-email) vs "Proposed" (Paystack cart + checkout) side by side, using the real product/pricing data — so this is a real comparison to look at, not just prose. Faithfully recreates the live site's brand (Quicksand font embedded, exact color tokens from `Layout.astro`). Non-functional (no real cart/payment wiring) — purely for the decision conversation with Kerry. Private by default; needs sharing from the artifact's share menu before sending to her.
- [x] **Deploy the Sanity Studio**: done 2026-08-08, live at https://souper-troopers.sanity.studio/. Gated behind Sanity's own login — Kerry/Shan will need to be added as project members (Sanity project settings → Members) before they can actually access it.
  - **⚠ Schema changes do NOT reach the hosted Studio until you run `npx sanity deploy` from `studio/`.** `sanity dev` reads `studio/schemaTypes/` straight off disk, so localhost:3333 is always current while the hosted Studio stays frozen at its last deploy — they drift silently and nothing warns you. Bit us on 2026-08-11: `pressMention` and `supporter` had been added and `shopItem` had gained `slug`/`details`/`soldOut`, but the hosted Studio still served the 2026-08-08 schema, so those types were simply absent for anyone using it. Redeployed the same day. **Deploy the Studio whenever `studio/schemaTypes/` changes**, and hard-refresh afterwards — the Studio caches its assets aggressively, so a normal reload can still show the old schema.
  - The Sanity dashboard URL (`sanity.io/@<org>/studio/peurk3tu9x14idjodigm0lp6/...`) and `souper-troopers.sanity.studio` are the *same* deployed app — `appId` in `studio/sanity.cli.ts` ties them together. Don't chase a difference between them; there isn't one.
  - `autoUpdates: true` means the hosted Studio runs a newer Sanity than the local one (6.9.2 vs 6.9.1 at last deploy). Harmless, but it's why `sanity deploy` prints a version-drift warning — test locally on matching versions before deploying anything schema-sensitive.
- [ ] **Kerry & Shan need access to** (noted by user 2026-08-09, not yet granted): GitHub org (`souper-troopers`), Sanity project (Members, see above), Netlify team ("Souper Troopers"), and Cloudflare (for the Web Analytics dashboard added 2026-08-09 — either full dashboard access or at minimum a way to view the stats). Same ownership reasoning as the rest of this checklist — invite via each platform's own team/member settings rather than sharing the user's personal logins. **Netlify access needs a deep-link, not just an invite (added 2026-08-10)**: since the auto-rebuild webhook is staying off (see "Publish → rebuild pipeline" above), manual redeploy via the Netlify dashboard's Deploys page ("Trigger deploy") is now the actual publish step after a batch of Sanity edits — send Kerry/Shan the direct link to that page (https://app.netlify.com/projects/souper-troopers/deploys?filter=main) alongside the team invite, not just the invite itself.

## Before real launch (pointing soupertroopers.org at this site)
- [ ] Set `PRE_LAUNCH_NOINDEX = false` in `src/layouts/Layout.astro` — added 2026-08-08 so search engines don't index the pre-launch preview URL under the wrong domain. **It's a flag rather than a line to delete (changed 2026-08-12):** `Layout` also takes a per-page `noindex` prop, used by the internal `/request-for-comment` and `/google-listing` pages, and both feed the *same* meta tag so no page emits two. Deleting the blanket instead of flipping the flag would have published both internal pages.
- [ ] **Remove the standing `mcp__Sanity` allow rule from `.claude/settings.local.json`** (added 2026-09-13 at the user's request). While the site is pre-launch it lets Claude write to the production Sanity dataset without pausing, which the user judged low-risk; after launch the same write changes the public site, so it should go back to asking. The file is gitignored, so nothing in the repo will show it is still there.
- [ ] **Videos on a personal YouTube channel - check at handover (noted 2026-09-25).** On hold for now:
  the plan is Shan adding us as an **Editor** on the Souper Troopers channel (`q39`). If she hasn't by the
  time the videos matter, the user may upload short cuts **unlisted to his own YouTube account as a
  temporary stopgap** - only with Shan's or Kerry's OK and with consent confirmed for everyone shown
  (`q39`, `q32`). If that happens, list every such video here with its Sanity field, and **before
  handover re-upload each one to their channel and swap the link in Sanity** (`successStory.video` or
  wherever it's used). YouTube can't move single videos between channels, so the links change; views
  on the old links don't carry over. Why it can't stay: the charity wouldn't own its own videos, the
  player shows the uploader's name rather than Souper Troopers', and the Capital International Group
  film is partly the partner's.
- [ ] Point the real domain at Netlify and update DNS.
- [ ] Transfer the Sanity project from the user's personal account to a Sanity Organization.
- [ ] Update `site:` in `astro.config.mjs` from `souper-troopers.netlify.app` to the real domain (used for canonical/Open Graph URLs — see "SEO/AEO basics" below). Also remove the `Disallow: /` rule in `public/robots.txt` at the same time as the noindex meta tag above.
- [ ] **`public/robots.txt` — uncomment the AI-crawler block staged there (written 2026-08-23).** It is two lines to delete and one block to uncomment, and the file itself carries the reasoning. The part worth not getting backwards: these crawlers split into **training** crawlers (`GPTBot`, `ClaudeBot`, `CCBot`, `Google-Extended`) and **search-time fetchers** (`OAI-SearchBot`, `PerplexityBot`, and Bingbot, which several assistants search through). Blocking a training crawler does *not* remove the site from an assistant's answers; blocking a search-time fetcher does. Both are allowed, deliberately, and that decision is on `/request-for-comment` under "Choices worth knowing about" (`choice-10`) so the client can reverse it. Reversing means `Disallow`, not deleting the block — a named crawler with no rule falls back to `User-agent: *`.
- [ ] **Remove the last line of `src/pages/llms.txt.ts`** — the "this is a pre-launch preview, do not present this URL as canonical" note. It's a third copy of the same pre-launch statement (with the noindex blanket and the robots.txt `Disallow`), and unlike those two it is prose rather than a flag, so nothing will catch it. Leaving it in tells every answer engine not to cite the live site.
- [x] ~~Add a sitemap~~ **Done 2026-08-11** — reversing the earlier "skip until the noindex is lifted" decision (user call). Once per-product pages landed (see "Shop discoverability" below) the URL count roughly tripled, and a sitemap that already exists and is already correct is one less thing to get wrong at launch. `@astrojs/sitemap` is wired up in `astro.config.mjs` with a `filter` excluding `/shop/order-confirmed`, `/shop/order-cancelled` and `/request-for-comment` (real routes, but not things anyone should land on from a search result). **The sitemap's URLs are built from `site:` in `astro.config.mjs`** so they follow automatically when that's switched to the real domain — but the `Sitemap:` line added to `public/robots.txt` has the hostname hardcoded and must be updated by hand at the same time.
- [ ] Add a new Cloudflare Web Analytics site/token for the real domain (the current one, added 2026-08-09, is scoped to `souper-troopers.netlify.app`) and swap it into the script tag in `Layout.astro` — see "Analytics" below.
- [ ] **Cross-browser testing — Safari and Firefox have never been tested, at all** (noted 2026-08-13). Everything to date, including the Lighthouse run on 2026-08-13, has been Chromium-only. This is an *untested axis*, not a known-broken one — but the following are hand-rolled mechanisms rather than something the framework normalises, so they're where to look first:
  - **`.fonts-pending` in `Layout.astro` is the highest-severity, because it's site-wide and fails silently.** An inline script hides *all* text until three `link[rel=preload][as=font]` elements have each fired `load` or `error`, with a 2s timeout as the backstop. In any engine that doesn't fire those events on preloaded fonts, every page renders blank text for a full two seconds until the timeout rescues it. That reads as slowness, not as a bug, so it won't announce itself — watch first paint specifically rather than just confirming the page eventually appears.
  - **Link prefetching** (fixed 2026-08-13, verified in Chromium only). Safari doesn't support `<link rel="prefetch">`, so Astro falls back to a low-priority `fetch()`. Confirm in the Network panel that navigations actually come from cache. This exact feature was already silently doing nothing once (see "Link prefetching" below) — the same "config looks right, nothing happens" failure applies to the fallback path.
  - **The scroll handlers in `index.astro`** (hero parallax + the continuous header fade), both driven straight off `window.scrollY`. iOS Safari's momentum scrolling and rubber-band overscroll — which yields a *negative* `scrollY` — are the classic divergence. **Test on a real iPhone, not just desktop Safari**; the two aren't equivalent, and the last mobile-only bug (prefetch) was invisible on desktop.
  - **Both masonry mechanisms** — `Masonry.astro`'s JS measurement pass, and the CSS multi-column `.story-masonry`. See "Masonry layouts" below for why there are two.
  - ~~**One asymmetry already spotted in passing, not a confirmed bug:** the localStorage write in `src/lib/cart.svelte.ts` is unguarded.~~ **Confirmed and fixed 2026-09-07.** `typeof localStorage !== "undefined"` proves the API *exists*, not that it *works* — Safari in private browsing, and any browser set to block site data, expose it and then throw on `setItem`. The throw escaped the `$effect`, so the cart stopped updating rather than merely failing to persist. Verified in WebKit with `setItem` stubbed to throw: before, an uncaught `QuotaExceededError`; after, the count goes empty → 1 on Add to cart and nothing escapes. **Not persisting is the accepted outcome** — the cart works for the session and does not survive a reload.
- [x] **Netlify Forms notification email — moved off a personal address 2026-08-15.** It *was* configured (to the user's personal inbox), so contact submissions were being received rather than lost — the 2026-08-09 worry that it "may never have been set up at all" turned out to be the wrong half of the problem. Now changed to an organisation address, which is the same ownership principle as the rest of the account checklist: a notification going to a volunteer's inbox means the charity stops hearing from its own contact form the day that volunteer steps away. **Worth one live test submission after launch** to confirm the new address actually receives.
- [ ] ~~**Netlify Forms notification email — one form now, and it's ours to set.**~~ Only `contact` remains a Netlify Form. It's a dashboard setting (Site configuration → Forms → Form notifications), not anything in code or Sanity, so nothing in the repo shows its current value — which is why it needs checking rather than reading.
  - **Point it at `info@soupertroopers.org`.** Chosen rather than asked: the contact page's own directory already routes "Anything else" there, and a general contact form is exactly that. Kerry can redirect it in seconds later, so putting it to her would spend her attention on something reversible and obvious. **Don't add it to the RFC page** — it never was there, and that page is for decisions only she can make.
  - Worth confirming before launch that it points somewhere monitored: raised 2026-08-09 when the user realised it may never have been set up at all, and a missed submission on a public form is a lost enquiry.
  - The `new-comment` form is **gone** (2026-08-15) — see the comments section above.
- [x] **Sanity → Netlify auto-rebuild webhook: decided 2026-08-10, staying off.** Manual redeploy (after a batch of Sanity edits, via the Netlify dashboard) is the chosen ongoing workflow, not just a pre-launch stopgap — see "Publish → rebuild pipeline" above. The webhook itself is left configured, not deleted, in case this is ever revisited.

## Content still needed
- ~~Shop pricing & fulfillment~~ **Pricing resolved 2026-08-09** — see "WooCommerce integration" and "Payment processor" below: real prices/variants/photos now live in Sanity, and real PayFast checkout is live. **Fulfillment (stock/inventory tracking, who prepares orders) is still open** — no automated inventory exists (deliberate, see `docs/shop-checkout-decision.md`), collection stays manual (in-person or buyer-arranged courier) regardless. `OrderForm.svelte` (the old email-request flow) has been removed, replaced by the cart.
- **More media generally, plus placement recommendations** (broadened by user 2026-08-09 — was previously just the hero-video item below): waiting on Kerry/Shan for a wider set of photos/videos to work with beyond what's currently in the site, **and** their input on where specific pieces should actually go (homepage, team page, CAST journey, etc.) rather than us guessing placement. Noted as an open ask on the `request-for-comment` page.
  - **Video for the homepage hero specifically — now an active plan, not just an idea (updated 2026-08-11).** The user is strongly considering replacing the hero image with a short video; asked as a question on the `request-for-comment` page ("A video at the top of the homepage") so Kerry gets the call and can say what footage exists. If it goes ahead the parallax script in `index.astro` gets dropped along with the still. **Correction: the hero is `mandela-mural.png`, not `dignity-moment.jpg`** — this line said the latter until 2026-08-11; `dignity-moment.jpg` was then the default Open Graph share image set in `Layout.astro`, which is what the two got confused. (As of 2026-08-13 the share image is `mandela-mural.png` too — see "The share card" below — so if a video replaces the hero, the share card still needs a still.) Two source videos exist in `../souper-troopers-media/Content/Videos/` but neither is hero-ready: `Capital International Group - CSI Partner.mov` is 933MB / 7 min (a narrated piece, better suited to a "watch our story" section than a silent autoplay background), and `Anthony - Cast Model.mp4` is 92MB / 75s but portrait-oriented. Both also exceed GitHub's 100MB file-size limit, so raw files can't be committed to this repo regardless. Needs either: short (5-15s), silent, heavily-compressed (~2-3MB) b-roll shot specifically for a hero background, or the existing long-form videos uploaded to YouTube/Vimeo (unlisted) and compressed, then embedded as a click-to-play "watch our story" section (not autoplay).

## Open questions / follow-ups (noted 2026-08-09)
**Needs Kerry's input specifically** (quick-scan list — see individual items below for full context): Shmiley domain purpose (**Shan said "give Shmiley its own look" on 2026-08-15 — but that reply is ambiguous between "its own look *within* this site", which is cheap, and "its own separate site", which isn't; re-asked, and it's Kerry's spend either way**), EFT bank account details, which donation channel is most used, **real product descriptions for the shop items** (added 2026-08-11 — still the top content gap; 1 of 12 landed 2026-08-15, see "Shop discoverability" above).

**Three of Shan's 2026-08-15 replies were recorded but deliberately not treated as settled** — see "RFC page: how replies are recorded" below for the mechanism. The one worth flagging outside that section: **"each person who comes through the programme signs a consent form" is not yet evidence that anyone may be named on the public site.** An intake form is normally consent to take part and be photographed for the organisation's own use; a web page is permanent and searchable by the person's name for years, including by a future employer. Read the actual form before publishing any named story from the March 2026 magazine. (WordPress/WooCommerce access and the checkout build-vs-manual decision are now resolved/moot — see "WooCommerce integration" and "Payment processor" below.)

**Kerry should be briefed on** (things to *tell* her, not ask her — quick-scan list): she and Shan need inviting to GitHub/Sanity/Netlify/Cloudflare (see Account setup checklist above); Cloudflare Web Analytics doesn't update in real time (see "Analytics" below); the new Sanity dataset backup system now exists (private `website-backups` repo, weekly export — see "Working agreement" above), including that it contains personal data so access to that repo should stay limited.

- [x] **Sanity backup automation — secrets set, code committed & pushed to `dev`** (2026-08-09): `SANITY_API_TOKEN` (Viewer/read-only) and `BACKUP_REPO_TOKEN` (fine-grained PAT, write-scoped to `website-backups` only) are both set on `souper-troopers/website`. **Also confirmed: `StephenSPaul` doesn't have admin rights on the `website` repo either** (same permission gap as the earlier repo-creation issue) — setting secrets there needed switching to `Memeplexx`. Worth deciding who actually administers org repos going forward rather than hitting this every time.
  - **Root cause of that recurring confusion, found 2026-08-12: `git` and `gh` authenticate as different accounts.** `gh api repos/souper-troopers/website --jq .permissions` as `StephenSPaul` returns `{"admin":false,"maintain":false,"pull":true,"push":false,...}` — no push rights at all. Yet `git push` works fine, because the remote is `git@github.com-memeplexx:...`, an SSH host alias using the **Memeplexx** key. So pushes succeed as Memeplexx while every `gh`/REST call runs as StephenSPaul and 403s on anything privileged. That's why it looks arbitrary which operations need the account switch. Both accounts are already authenticated in `gh`; `gh auth switch --user Memeplexx` (and back) is the workaround, or give `StephenSPaul` real rights on the org and stop maintaining two identities.
- [x] **Sanity backup automation — fully verified working end-to-end** (2026-08-09): merged `dev` → `main` twice (user approved both, two Netlify credits spent) to test via `workflow_dispatch`. First run failed (`--project` isn't a real flag, fixed to `--project-id`); second run succeeded — confirmed `production-2026-08-09.tar.gz` actually landed in `souper-troopers/website-backups/sanity/`. Weekly schedule (Sundays 03:00 UTC) is now live on `main`. Dispatching/re-testing this workflow needs the `Memeplexx` account — `StephenSPaul` lacks admin rights to do so, same pattern as secrets/repo-creation.

- **Press mentions — `order(date desc)` was silently wrong (fixed 2026-08-15).** `date` is optional on `pressMention`, and GROQ sorts nulls **first** under `desc` — so the two mentions migrated before the field existed outranked every dated one, which is the exact opposite of "newest first". Now `order(defined(date) desc, date desc)`. **Any optional field used for ordering has this bug**; check the others if more sorting is added.
  - **Shan's press links (2026-08-15) carried Mailchimp tracking parameters** (`?mc_cid=…&mc_eid=UNIQID`) because they were copied out of a newsletter. `UNIQID` is an *unsubstituted merge tag*, so the URL is not merely untidy — strip the query string before storing. Two of the three are in Sanity; the **Good Things Guy** one is still not, and the missing piece has swapped over (2026-08-27). The *headline* is now known — Shan supplied it on 25 August ("Seen, Supported and Moving Forward: Sidney Takes the Next Steps to Rebuild His Life") — but **the URL was never written down**, and it is not recoverable: goodthingsguy.com serves a Cloudflare challenge to every automated fetch (WebFetch, curl with a browser UA, and its own WordPress REST API all 403), and a web search surfaces a *different* Sidney article (`/another-milestone-sidney-clearer-vision/`) whose headline does not match. **Don't pair Shan's headline with that URL.** Re-asked on `q10`. A caution worth carrying into that: from what is readable, the story centres on the content creator who met Sidney and the fundraising that followed, so whether it is really coverage *of Souper Troopers* is a question for the client, not an assumption. Same reason the Good Things Guy mention already on the site was never verified — it is not a problem with the link.
- [x] **Social links**: added as a footer-only icon row under "Follow us" in `src/layouts/Layout.astro`, hardcoded (agreed with user 2026-08-09 — same rationale as the hardcoded nav links: rarely-changing, not worth a Sanity round-trip). URLs pulled from the live old site (soupertroopers.org) HTML: Facebook `facebook.com/soupertroopers`, Instagram `instagram.com/souper_troopers`, LinkedIn `linkedin.com/company/souper-troopers-npo`, TikTok `tiktok.com/@souper_troopers`, YouTube `youtube.com/@SouperTroopers1818`.
- [ ] **Shmiley domain — now flagged as directly relevant to shop work** (raised again by user 2026-08-09, while mid-scoping the PayFast checkout build): Kerry mentioned buying a domain for "Shmiley" — purpose still unclear, but Shmiley (Pty) Ltd is literally the entity running the shop (Troopers Coffee, African Worry Dolls), so there's a real chance she's picturing the shop as its own separate domain/site rather than a section of the main site. Doesn't block scoping/building now (Sanity content and the PayFast integration code stay portable regardless of final domain), but **needs to be asked before shop work goes live** — bundle with the other shop questions for Kerry (WordPress/WooCommerce access, the checkout build-vs-manual decision).
  - **Updated 2026-08-11 — the SEO motive is now handled without a second site.** The user clarified that Kerry's stated reason for the domain is search-engine/LLM discoverability of the products. That premise doesn't hold: a new domain has no accumulated authority, and rendering the same catalogue on two hostnames splits signals rather than doubling them. Per-product pages, `Product` structured data and a sitemap were built on *this* site instead (see "Shop discoverability" above), which is what actually delivers what she's asking for. **Cost of the split (added 2026-08-11)**: a second site adds no new subscription — Netlify's free tier covers multiple sites on a team — but it isn't free either. It draws on the *same* 300 credits/month and build-minute allowance, it's a second manual redeploy every time content changes (already the publish step, see "Publish → rebuild pipeline"), and the Shmiley domain carries an annual renewal. Framed for Kerry in those terms on the `request-for-comment` page rather than as "it costs more". **Current recommendation to Kerry: 301 the Shmiley domain at `/shop`** — it keeps the domain useful, consolidates authority onto the established one, and stays fully reversible. A genuinely separate Shmiley site is now a *brand* decision (does Shmiley want its own identity aimed at shoppers rather than donors?), not an SEO one, and the asymmetry favours waiting: splitting later is a routine migration of a catalogue that already ranks, whereas starting split means launching cold. None of the work above is wasted either way — the product pages, schema and descriptions travel with the content. Framed for Kerry in these terms on the `request-for-comment` page.
  - **Candidate technical answer, if she does want a separate Shmiley domain** (discussed 2026-08-09, not yet built — only worth pursuing once her actual intent is confirmed): three options were weighed —
    1. **Recommended**: a second, small, standalone static site for the Shmiley domain (just a landing page + the shop), built from the *same* components/design/Sanity content as the main site — no new stack, no server needed, least new infrastructure. This is the one to lead with if she confirms she wants a separate presence.
    2. Point both domains at the exact same deployed site — simplest possible, but both show the *identical* full site, not really "the shop has its own presence."
    3. One app serving different content per domain at request time — technically possible but needs switching from static to server-rendered, a real stack change (contradicts the "Hosting" line in "Stack" above) — not worth it for what's being described here.
  - Framed non-technically for Kerry on the `request-for-comment` page (see below) — not exposing this level of detail to her, just that it's "very achievable, reuses everything, no rebuild from scratch."
- [x] **WooCommerce integration — superseded by a one-time migration into Sanity, WooCommerce dependency now fully removed** (2026-08-09): the original plan (this line, until today) was ongoing WooCommerce API dependency as the ever-live source of truth. That got revisited later the same day when checkout came up — see "Payment processor" above — and the final shape is better: real product/variant/pricing data (and real photos) were pulled from the live WooCommerce site **once**, via its embedded variation JSON (`data-product_variations`), and migrated into new Sanity types `productCategory` + `shopItem` (replaced the old `product` type entirely — see `studio/schemaTypes/`). Sanity is now the sole, permanent source of truth for shop content; the old WordPress/WooCommerce site could be fully retired without breaking anything here. Solves the "Shop pricing & fulfillment" gap under "Content still needed" above with real, confirmed data — 3 categories, 11 items, all real prices/photos. Background reasoning in `docs/woocommerce-product-data-decision.md` (now historical — written before this pivot, kept for context on why WooCommerce isn't a live dependency).
  - ~~Needs from Kerry: WordPress login...~~ **No longer needed** — turned out unnecessary once we pivoted to the one-time-migration approach. Real product/variant/price data (and photos) were pulled straight from the live site's *public* product pages (their embedded `data-product_variations` JSON, no login required), so WordPress/WooCommerce access was never actually used and isn't needed going forward either. Remove this from anything sent to Kerry.
  - Checkout (how payment actually happens) is a separate, still-open question from product *data* — not decided here.
- [x] **Shop page form has no CAPTCHA**: fixed as part of the Netlify Forms rollout below — `OrderForm.svelte` now submits to Netlify Forms (with a honeypot field) instead of building a `mailto:` link.
- [x] **Contact us form**: added to `src/pages/contact.astro` — name/email/message, Netlify Forms + honeypot, same pattern as the shop form.
- [x] **Analytics**: **Cloudflare Web Analytics** live in `src/layouts/Layout.astro` with the user's real site token (added to their Cloudflare account for `souper-troopers.netlify.app`, 2026-08-09). Chosen over GA4 (heavier/cookie-based) and Plausible (no free tier). **Note for the future domain-launch checklist**: Cloudflare Web Analytics tracks per registered hostname — when the real domain goes live, a *new* site/token likely needs to be added in the Cloudflare dashboard for that hostname (the current token is scoped to the Netlify preview URL), then swapped into this script tag. **Remember to tell Kerry & Shan (2026-08-09, when granting their Cloudflare access above) that the dashboard doesn't update in real time** — Cloudflare Web Analytics data typically lags, so a visit made just now won't necessarily show up immediately; avoid them thinking it's broken.
- [x] **SEO/AEO basics** (2026-08-09): added canonical URLs, Open Graph + Twitter Card meta tags (default share image — see "The share card" below), JSON-LD structured data (`schema.org NGO` type, in `Layout.astro`, populated from Sanity `siteSettings`), `public/robots.txt` (currently `Disallow: /` to match the existing noindex meta tag), and `public/llms.txt` for AI-agent/answer-engine discoverability. `site:` in `astro.config.mjs` is set to `https://souper-troopers.netlify.app` (confirmed live 2026-08-09) — canonical/OG/JSON-LD URLs all resolve correctly now. **Extended 2026-08-11** with per-product pages, `Product`/`Offer`/`BreadcrumbList` structured data and a sitemap — see "Shop discoverability" above.
- [x] **Social links display**: old site (soupertroopers.org) showed a subset (Facebook, LinkedIn, Instagram) as icons in the header nav, plus the full set (+ YouTube, TikTok) as an icon row under a "Follow us" heading in the footer. Implemented footer-only (see "Social links" above).
- [x] **Donate page — payment provider icons**: added a small SVG icon to each "Ways to give" card in `src/pages/donate.astro`. PayPal uses a recognizable brand-glyph path in PayPal blue; EFT, SnapScan, and Monthly giving use generic representative icons (bank, QR code, recurring-arrows) rather than exact official logos, since no verified/official SnapScan or PaySoftImpact logo asset was sourced — hand-recreating an exact brand mark from memory risked misrepresenting it. If real official logo files (PNG/SVG) are ever supplied — e.g. from snapscan.io's brand/press page — swap them in `src/assets/images/` in place of the SVGs.
- [x] **Monthly giving — external redirect notice**: added "You'll be securely redirected to PaySoftImpact to set up your monthly gift" under the Give Monthly button in `donate.astro`, since it's a fully external hosted checkout we don't control the UI of — this at least sets the expectation before the click-through.
- [ ] **Which donation channel is most used? — answered 2026-08-25 by Shan: "YOCO and EFT, Paypal for overseas"**, and the answer exposed a gap rather than settling the ordering. **Yoco is not on the donate page at all** and appears nowhere in `src/`; the card route there is PayFast, inherited from the current site. So the most-used method is the one a visitor cannot pick. Asked how Yoco is actually taken (payment link vs card machine at the Hub) before reordering the cards — reordering to put a missing method first would be worse than the arbitrary order it replaces. Original framing follows. Worth asking Kerry directly: orgs often nominally support many channels but get the bulk of volume through just one. Proposal once answered: feature/order the "Ways to give" cards on `donate.astro` by actual usage (most-used first or visually emphasized) rather than the current arbitrary EFT/SnapScan/PayPal/Monthly order.
- [ ] **EFT bank account details missing**: the Direct EFT card on `donate.astro` says "email your proof of payment" but never actually shows the account holder name, bank, branch code, or account number — same gap as the old site (per the Notion discovery doc: "EFT bank details — not shown on the current site; needed if EFT is to be presented on the new site"). Need these from Kerry/Shan before the card is actually usable for a first-time donor.
- [ ] **Section 18A certificate issuance — currently fully manual**: donor emails proof of payment, staff manually compose a certificate. Possible improvement (not yet built, needs a decision first): replace the "email us" instruction with a proper form (name, amount, date, tax number) that auto-generates the PDF from a template — cuts staff effort from composing to reviewing/sending. Full automation (payment confirmation → certificate sent with no human step) is realistic only for the electronic rails (SnapScan/PayPal/PaySoftImpact, which confirm payment programmatically) not EFT (needs bank reconciliation, out of scope). Any of this needs a small backend/serverless function — this site is currently pure static, so it's a real stack-scope decision, not a quick add. Any donor-facing form built for this needs the same CAPTCHA treatment as the shop and contact forms above — worth deciding spam protection once, across all three forms, rather than per-form.
- [x] **Goods donation tiles (get-involved.astro)**: restored the "email manager@soupertroopers.org to arrange" line (was on the old site, missing here) and made each goods-tile a `mailto:manager@soupertroopers.org?subject=Donation drop-off: {category}` link. **Treated as an interim fix, not the real answer** — see "Forms should move off mailto onto real backend" below, which the user raised immediately after this.
- [x] **Forms moved off mailto onto Netlify Forms** (raised by user 2026-08-09, implemented same day): built the Shop order-request form (`OrderForm.svelte`) and the new Contact form (`contact.astro`) on Netlify Forms instead of `mailto:` — plain HTML `<form data-netlify="true">` submission via `fetch`, with a honeypot field (`bot-field`) on each for spam filtering, no backend code, no new dependency. Since `OrderForm.svelte` is a Svelte island (hydrated client-side), also added a hidden static duplicate of the form in `shop.astro` itself — Netlify detects form names by scanning the *built* HTML at deploy time, and a plain Astro-rendered duplicate guarantees detection regardless of how the island hydrates.
  - **Confirmed fully working 2026-08-09** (re-verified with a real submission after all the subsequent deploys for the Sanity backup and shop/checkout work): originally 404'd because "Form detection" (Site configuration → Build & deploy → Post processing) was off; user enabled it, and the next fresh deploy picked it up. A live test POST of `form-name=contact` now returns `200`. (Note: `order-request` no longer exists as a Netlify Form — that form was removed entirely when the shop cart replaced it, see "WooCommerce integration"/"Payment processor" above.)
  - The goods-donation tiles (get-involved.astro) and Section 18A "email us" flow are still mailto — deliberately left as-is for now; revisit once the Netlify Forms pattern above is confirmed working live.
- [ ] **Suggested donation amounts**: considered adding rand-amount quick-pick tiles (e.g. "R150 / R350 / R500 / R1000") tied to specific funded items (transport, course fees, ID documents, care packs), a pattern seen on comparable charity sites. Shelved (user decision 2026-08-09) — unconfirmed whether donations are actually earmarked to specific costs (vs. pooled into general funds), so a specific "R150 = transport" claim could be inaccurate/misleading. **Worth raising with Kerry as a suggestion** rather than building speculatively — if she confirms real per-item costs, the safer version (amount quick-picks alone, no specific-outcome claim) could go in quickly.

## Source of truth for requirements
Website scope/requirements come from the "🌐 Souper Troopers — Website Discovery" Notion database, not from files in this repo. Access via the Notion MCP connection (see `.mcp.json`). Check it for current answered/open questions before assuming scope is settled.

## Masonry layouts — which of the two to use (added 2026-08-11)
There are deliberately two mechanisms, and the choice is about **reading order**, not looks:
- **`src/components/Masonry.astro`** — CSS Grid plus ~30 lines of vanilla JS that measures each item and sets `grid-row-end: span N`. Items flow **left-to-right in DOM order**. Use this by default, and always where sequence carries meaning. No dependency; degrades to a plain equal-height responsive grid if the script doesn't run. Accepts `min` (column width) and `gap` props.
- **`.story-masonry` (`our-work.astro`)** — plain CSS multi-column, global CSS in `Layout.astro`. Fills column 1 top-to-bottom *before* starting column 2, so item 2 sits below item 1, not beside it. Fine for an unordered set; wrong for anything sequential.
  - **`.pay-masonry` (`donate.astro`) was retired 2026-09-14**, on exactly the trigger predicted below: EFT became a lead card, so order started to matter. It did not move to `Masonry.astro` either — with five cards of known shape, a plain grid (EFT full width, the other four two by two) needs no measuring at all.

**Migrating those two to `Masonry.astro` was considered and declined (2026-08-11).** Zero-JS CSS columns have no layout-shift risk at all, and both live on public pages where that matters — CLS is a ranking signal, which cuts directly against the discoverability work above. Neither page needs order today, and swapping is a one-line change on the day one does. **The likely trigger is the donate page**: if Kerry answers the open "which donation channel is most used?" question and the "Ways to give" cards get reordered by actual usage, column-wise fill would undermine it — with 6 cards in 3 columns the top row reads 1, 3, 5, not 1, 2, 3. Switch `pay-masonry` to `Masonry.astro` at that point, not before.

**Gotcha — why `Masonry.astro`'s script is `is:inline` and sits immediately after the grid element.** An ordinary Astro `<script>` is bundled as a deferred module, so it runs after the document parses and usually *after first paint*: visitors see the plain grid render and then visibly snap into the packed layout. Placed inline directly after the grid, it runs synchronously the moment that element has been parsed, so the packed layout is what gets painted first. Don't "tidy" it into a normal `<script>` — that silently reintroduces the shift. Consequences of being inline, both deliberate: it's plain JS (inline scripts are passed through untouched, no TypeScript, no bundling), and it's duplicated once per instance on a page, hence the `window.__stMasonry` shared-function guard. It finds its own grid via `document.currentScript.previousElementSibling`, so instances don't need ids.

**Residual shift that is NOT fixable in the component**: `.fonts-pending` sets `color: transparent` until Quicksand loads, and the fallback font's metrics differ, so card heights change when the real font lands. The `ResizeObserver` re-packs at that point. This reflow is site-wide, not masonry-specific — masonry just makes it more visible, because cards move vertically instead of only re-wrapping.

Native `grid-template-rows: masonry` would replace both approaches, but as of 2026 it's still flagged in Firefox and unshipped elsewhere.

**`.grid-fill` — use it on any grid whose item count is data-driven (added 2026-08-11).** `.grid-2/3/4` use `repeat(auto-fit, ...)`, and `auto-fit` *collapses* empty tracks, so a grid holding fewer items than columns stretches them across the whole row. That's fine for a deliberately short row of text cards and wrong wherever the count comes from content — it was found on `/shop/gift-tags/<item>/`, where "More from" had one sibling left and rendered its thumbnail at **1012px against the actual product photo's 510px**. `.grid-fill` (used *alongside* `.grid-N`, not instead of it) swaps in `auto-fill`, which keeps the empty tracks so items stay one column wide however few there are. The tell is a card containing a square image, since the image scales with the card.

## Colour is an affordance — teal on text or button shapes means interactive (added 2026-08-11)
**The rule: a teal on *text*, or on a *button-shaped element* (pill/circle with a saturated fill and white bold centred label), means you can act on it. Static text, figures, labels and badges use `--st-ink` or a muted `rgba(36, 35, 43, …)`, never a teal.**

**Teal as ambient surface is explicitly fine** — gradients, hairline borders, decorative rules, low-opacity tints, section backgrounds. Affordance is read from a bundle of signals (colour **+ shape + position + typography**), not hue alone, and nobody tries to click a section background. Two reasons this is deliberate rather than a loophole: a brand colour banned from all decoration stops being a brand colour (this teal is from the official brand document), and if teal marked *everything* interactive equally there'd be no hierarchy left — a primary CTA can't outrank forty teal links sharing its colour. The intended stack is: saturated fill + pill = primary action; `--st-teal-dark` + underline = link; tint/border/gradient = brand surface; ink = static content.

Established by an audit of every page and component on 2026-08-11, after the palette had no reserved action colour and the two had drifted together. The worst case was the shop cards, where the coding was **exactly inverted**: `.item-card-price` was bold teal-dark while the product-name link directly above it was `color: inherit` + `text-decoration: none` — so the static price looked like the link, and the actual link looked like static text and was invisible to anyone not hovering (i.e. every touch user). Prices, stat figures, press eyebrows, B-BBEE values, payment icons and `.badge`/`.badge-on-dark` all moved to ink.

**`.impact-stat strong` is white, not a teal — don't put it back.** It was moved to `--st-teal-light` in the first pass on brand-family grounds, which was wrong: it's still teal on static *text*, and it contradicted `.stat strong` (identical content type) going all the way to ink. `.path-fact` had already settled this exact question — see its comment: a static figure at that size doesn't need a colour to stand out. White also takes it 9.42:1 → 15.55:1.

**Corollary — don't put `text-decoration: none` on a body link.** There is deliberately no global underline reset, so prose links inherit the browser's underline and that is the non-colour cue colour-blind visitors rely on. Several links had opted out and styled themselves on `:hover` only, which is not an affordance on touch. `.item-card h3 a`, `.back-to-category a`, `.cart-empty-link`, `.back-link` and `.breadcrumbs a` were all fixed this way. Hover may change *colour*; it must not be what reveals that a thing is a link at all.

**Deliberately left teal — don't "fix" these:**
- **Ambient surfaces** (the large category, per the rule above): the `.hero`/`.stories-band` gradients, `.quote`'s left border, the CAST connector rule, `.badge`'s 12% tint, the contact toast background, the homepage BrushRing. Also anything inside an `<a>` wrapper, which is correctly interactive: `.category-tile-cta`, `.action-cta`, `.path-*`, `.cart-count`.
- `.glow-word` (`Layout.astro`) — animated emphasis word in headlines. The one intentional teal-on-static-text exception: it's a documented feature, and nothing around it is clickable.
- `.cast-letter` / `.step-number` — filled teal circles marking sequence steps. **The weakest remaining case, and knowingly accepted**: saturated fill + circle + white bold text is both button-coloured and button-shaped. What saves it is context — C-A-S-T and 1-2-3 in an obvious sequence read as ordinal markers, not controls. Changing them is a redesign rather than a recolour, so it needs a design decision, not a token swap.

**Two contrast problems the audit found that are NOT fixed, because fixing them means touching brand tokens or a section's design:**
1. **`a { color: var(--st-teal-dark) }` is 4.29:1 on `--st-bg`** (`#faf9f6`) — every ordinary prose link on the site is marginally under the 4.5:1 AA threshold. It clears AA on white cards (4.52:1) but not on the page background.
2. **`.stories-band`'s white body copy is 2.76:1** at the teal end of its gradient — the whole band is under AA, not just links. A link on it was far worse (1.09–1.64:1, effectively invisible) until `.stories-band a { color: inherit }` was added; that brought the link to parity with its neighbours but did not fix the band.

Also noted and left alone as out of scope: `.btn-secondary` is white-on-green at **2.42:1**, which fails AA for its 16px bold label. (`.btn-primary` was listed here too, white-on-teal at 2.76:1, with the claim that fixing it meant changing a brand colour or the button system. **Fixed 2026-08-19, and that premise was wrong** — the fill was never the problem, the label was. See "The button system" below.)

**Confirmed by Lighthouse 2026-08-13 — the above hand-audit was right, and there is a third family it missed.** Run on `/`, `/donate`, `/contact` (a11y 91→96 after the touch-target fix below). Every `color-contrast` failure across the three pages reduces to just three colour pairs:
1. ~~**White on `--st-teal` (`#1babbe`) = 2.75:1** — `.btn-primary`, 7+ instances/page. The single biggest contributor, and still a brand/button-system decision, not a recolour.~~ **Fixed 2026-08-19 by changing the label, not the fill** — see "The button system" below. The claim that it needed a brand decision held only while the label was assumed to be white.
2. **`--st-teal-dark` (`#148294`) on `--st-bg` = 4.28:1** — ordinary prose links, as documented above.
3. ~~**Muted ink greys below `0.65` alpha**~~ — **fixed 2026-08-13**, and it was never a brand question: these are just opacity levels on `--st-ink`. Was `rgba(36, 35, 43, 0.42–0.64)` on `dt`, `.redirect-note` and small print, landing at 3.53–4.20:1.
   - **The threshold is alpha `0.65`, and one value covers every background this site uses** — computed, not guessed: `0.65` gives 4.75:1 on `--st-bg` `#faf9f6`, 4.91:1 on white cards, 4.75:1 on `#f6f6f7` tinted cards and 4.51:1 on the `rgba(36,35,43,0.08)` pill tint (`.badge`, `.fk-ask-number`), where `0.60` gives 3.91–4.20. So **`0.65`+ passes and `<0.65` fails, whatever it sits on** — use `0.65` as the floor for any new muted text rather than re-deriving it.
   - 18 declarations were raised. The **one deliberate exception is `.cart-empty-icon` at `0.18`** — a decorative glyph, not text, with `.cart-empty-text` saying the same thing in words beside it; there's a comment on it so it doesn't get "fixed".
   - **Two of them were invisible to the obvious grep.** `grep -rn "color: rgba(36, 35, 43, 0\.[0-9]*)"` misses (a) single-digit alphas like `0.6` if the pattern demands two digits, and (b) **unspaced inline styles** — one failure was `style="…color: rgba(36,35,43,0.6);"` in `donate.astro`, in the markup rather than a `<style>` block. Search `rgba(36,\s*35,\s*43` and check `style="` attributes too, or the audit will keep reporting a node the grep says doesn't exist.

**Touch targets — `target-size` now passes; keep it that way when adding icon buttons (fixed 2026-08-13).** `CopyButton.svelte` was a bare 14×14 icon with `padding: 0`, against WCAG 2.2's 24×24 minimum. **The fix has to grow the button's own border box** — axe measures `getBoundingClientRect()` on the element, so the usual `::after` hit-area overlay improves the real tap target but still fails the audit, because a pseudo-element does not enlarge its parent's rect. Now `min-width/min-height: 24px` with the icon left at 14px. Two things worth not undoing: **height was free** (the inline line box these sit in already measured 24px, so only width changed, by ~10px), and there is **deliberately no negative margin** clawing that width back — it would overlap the adjacent mailto link's rect, trading a size failure for mis-taps on the wrong control.

## The button system — four variants, and which to reach for (reworked 2026-08-19)
Prompted by the user finding the donate page's teal buttons "quite bold". The audit found the problem was **quantity, not hue**: five of the site's teal primary buttons sat in one masonry, all claiming to be the main action, while the EFT card — the one the copy calls "our preferred method" — was the only card with no control at all. Hierarchy exactly inverted from the stated priority.

- **`.btn-primary`** — saturated `--st-teal` fill with a **pure black** label since 2026-09-26 (was ink, 5.64:1; black is 7.62:1, the AAA level, hover 9.14:1 - the user found the ink label soft; an emboss was discussed and rejected, since a text-shadow doesn't raise contrast and softens 15px bold). The one persistent primary CTA (the header's Donate pill, the closing-CTA rows, Add to cart). **Ink, not white, and don't put white back**: white on `--st-teal` is 2.76:1 and was the site's single largest contrast failure, while ink on the *same* fill is 5.64:1 — so the brand teal survives untouched and only the label moved. It also reads calmer, which is most of what "bold" was describing.
  - **Hover brightens (`--st-teal-secondary`), it does not darken.** The old `--st-teal-dark` hover puts an ink label at **3.44:1**, so hovering would have failed the check the rest state had just passed. Any future hover state on a light-ink button has this trap.
- **`.btn-outline`** — transparent fill, ink border and label. Secondary *beside* a filled primary; that is the whole job, and it is why it stayed ink when the donate page went teal. Two equal teals side by side would destroy the primary/secondary read on the homepage and about closing CTAs.
- **`.btn-outline-teal`** — transparent fill, `--st-teal-dark` border and label, hovering to a filled teal-dark with a white label. **4.52:1 on a white card in both states** (it does *not* clear AA on `--st-bg`, so keep it on cards). For a group of **equal-weight controls that all act rather than navigate** — currently the donate page's five payment handoffs (six until Zapper went, 2026-09-14). Restores the colour affordance a bare ink outline lacks without a saturated fill competing with the header's one primary CTA.
- **`.btn-secondary`** — white on `--st-green`, **2.42:1, still failing**, and genuinely a brand decision rather than a label swap since the green carries no dark-label option that stays legible.

### Card actions: the `.card-cta` wedge (25 September)
One motif for every card that **navigates**: the card is the link, a faint teal wedge rises from its
foot, and the label sits over it, right-aligned in ink with an 18px arrow
(`src/components/CardCtaLabel.astro`; styles global in `Layout.astro`). Cards that **act** keep their
own controls - Add to cart, EFT's Copy bank details, FAQ chevrons, `.card-more`.
- **Look, as tuned with the user**: `--st-teal-light` at 0.2 (0.32 on hover), not the brand teal -
  "a lighter, subtle tone"; `clip-path: polygon(0 58%, 100% 38%, 100% 100%, 0 100%)`, a 20% slope,
  rising 12% on hover; the arrow slides 4px; no motion under reduced motion. `.card-cta` cards carry a
  1px `rgba(36,35,43,.07)` hairline with the shadow, because the tinted foot had no edge against the
  page. Ink on the wedge measures 12.6:1 at worst.
- **The wedge is `::after` at `z-index: -1` in an isolated card**, so it paints over the card's white
  but under every word. The label has 24px `padding-top` (so text above always clears the wedge) and
  an 8px negative bottom margin (16px off the card's foot). On phones plain `.card-cta` cards get 24px
  bottom padding so that holds; cards whose padding is on an inner body are excluded by class
  (`.pillar`, `.category-tile`, `.gi-card`, `.item-card`).
- **Cards that can't be one link** (a form, a "More" toggle, a row of links) keep the wedge, and only
  their own action moves it: `CardCtaLabel as="button"` (PayFast's submit) or `as="a"` (Corporate
  partnership's four cards; the shop's fulfilment card), or `.card-cta-action` links (Get Involved's
  audience cards, whose route links sit in the footer, underlined, with no arrows). The 24px above an
  action is the previous element's margin (`:has(+ .card-cta-action)`).
- **Wide cards: `.card-cta-wide`** draws the wedge as a band tilted by `--wedge-angle` (skewY about the
  bottom-right), so the slope matches the cards beside it: 5.5deg for Woolworths, 3.3deg for the
  shop's fulfilment card. Percentages go nearly flat on a card five times wider.
- **Where it is**: homepage pillars and "How to get involved"; Who We Are's news, Woolworths and the
  flip cards (`FlipCard.astro`); Get Involved's action cards, audience-card footers and scorecard
  flip cards; Donate's PayPal, debit order, SnapScan, PayFast and "Other ways to help"; /shop's tiles
  (white card box back, with a shared `#f3f2ef` photo stage) and fulfilment card; product cards;
  Corporate partnership. Get Involved's two audience cards themselves are **not** whole-card links -
  they open a panel.

⚠ **`.btn` carries `border: 2px solid transparent`, and nothing may override it to `none`.** It does two jobs: strips the UA border a `<button class="btn">` would otherwise draw, and gives every variant one border box so filled and outlined buttons are the same height. **This is not theoretical** — `.payfast-form button { border: none }`, written when that button was a filled pill, silently flattened it to bare unboxed text the moment it was demoted to an outline, and only a screenshot caught it. The same override was removed from `.contact-form .btn`, `AddToCartButton.svelte` and `CopyQuestionsButton.svelte` so the base rule actually holds. It also fixed a pre-existing 4px height mismatch between the paired buttons on the closing CTA rows.

**Buttons commit, links navigate — the donate page deliberately uses both** (asked 2026-08-19: should the "Ways to give" CTAs match the plainer underlined links in "Goods and products also help"?). Kept different, because the two sets differ in kind: the goods cards *navigate* to another page on this site, while the payment cards *act* — four hand off to an external payment provider, one submits a rand amount, one writes to the clipboard. A control about to move money should not look identical to one that opens a list. There is also a hard constraint: PayFast's is a genuine `<form>` submit and "Copy bank details" navigates nowhere, so **at least two of the six cannot be links whatever is decided** — making the other four links would put the inconsistency *inside* one grid, where it is actually visible.

~~**Still open, and it's Kerry's**: with all six payment CTAs equal-weight, nothing on the page says EFT is preferred even though the copy does.~~ **Handled by layout, 2026-09-14**: the EFT card now leads, larger and first, with a teal top rule. Its button deliberately stayed `.btn-outline-teal` like the other four, so the header's Donate is still the page's one filled primary. Promoting it to `.btn-primary` remains the stronger option if Kerry wants it. **Since 26 September its action is the footer label too** (the user's call: no pill): `CopyButton`
gained a `cta` prop rendering "Copy bank details" + copy icon as a `.card-cta-label .card-cta-button`
over the standard wedge; the card is `card-cta card-cta-wide` at `--wedge-angle: 2deg`, which matches
the slope the half-width cards get, and the footer row (`.pay-lead-cta`, grid area `cta`) has 24px
above it so the bank details and email lines stay clear of the wedge.

## Fonts — the custom font is currently OFF, and everything we learned getting there (2026-08-23)

**Current state: `USE_CUSTOM_FONT = false` in `src/layouts/Layout.astro`.** The site runs on a system stack (San Francisco on Apple, Roboto on Android, Segoe UI on Windows). Turned off at the user's request after the visible swap was judged worse than not having the brand font at all. Verified: **zero font requests, CLS 0** on `/`, `/about/` and `/shop/` at 390px and 1280px, and Vite tree-shakes the woff2 files out of `dist` entirely, so nothing is even shipped.

**This is expected to be revisited, not settled.** Quicksand is Souper Troopers' brand font, from their own brand document, so dropping it is a visible brand change. Flipping the flag back to `true` restores everything below in one move; it is all still here and still correct.

### If the client asks for a custom font, this is the thing to tell them
**On a static multi-page site there is no configuration that removes the first-visit font swap. There are only configurations that move the cost somewhere else.** Every option was measured; each one trades against a different thing:

| Approach | Swap visible? | What it costs |
|---|---|---|
| `font-display: block` (`.fonts-pending`, the old setup) | No — but text is **invisible** up to 2s | `/about/` LCP **2,234ms** vs 1,034ms with no custom font. LCP *is* the text on text-led pages, so it waits on the font by construction. |
| Metrics-matched fallback + `swap`, no preload | Yes, ~**930ms** first visit; ~**46–73ms** per navigation after | Nothing — this is the cheapest *with* a webfont |
| ...without the asset caching fixed | Yes, **360–520ms on every navigation, forever** | This was the actual complaint. See below. |
| Add `<link rel=preload>` | Shorter first-visit swap (~600ms earlier) | **~470ms of FCP site-wide**; up to **46% of LCP on `/shop/`** |
| No custom font | Never | The brand typeface |

**The pivotal discovery was that the swap-on-every-page symptom was not the font's fault at all** — it was a caching bug. This repo had no `netlify.toml` and no `public/_headers`, so Netlify's default `max-age=0, must-revalidate` applied to every content-hashed asset. Measured on production: a *second* navigation still spent **147ms** revalidating the woff2 (a 304, `transferSize` 300 bytes). `font-display: swap` blocks paint for ~100ms, so a font arriving inside that window never shows the fallback — 147ms misses it, the fallback paints, and the swap becomes visible on every single navigation however warm the cache. `public/_headers` now sets `immutable` on `/_astro/*`, which drops repeat-navigation `transferSize` to **0** and the swap window to 46–73ms. **That fix is worth having regardless of the font decision** — it applied to all JS, CSS and images too, and it partly undercut the link-prefetching work.
- ⚠ **Measuring this needs a real HTTP server, not Playwright request interception.** A first attempt rewrote the `Cache-Control` header with `page.route`/`route.fulfill` and got full `transferSize` on every navigation in *both* conditions — fulfilled responses bypass the browser's HTTP cache, so the interception destroyed the thing being measured. What works: serve `dist/` twice from a tiny Node server differing only in that header, drive both with fresh browser contexts, and **throttle to ~150ms latency** — on unthrottled localhost a revalidation costs ~1ms and the two conditions look identical.

### Everything below still applies whenever the flag goes back to `true`

`.fonts-pending` hid **all** text until Quicksand loaded (or a 2s timeout fired). That was a real choice — Stripe ships the same thing as `font-display: block` — but it had two costs, and they were the same root cause. On text-led pages the LCP element *is* text, so LCP could not happen until the font arrived (`/about/` measured **2,234ms**, against **1,034ms** with no custom font at all); and layout still ran on the *fallback's* metrics underneath, so the swap still reflowed, costing ~0.02 CLS.

Now: a **metrics-matched fallback** (`"Quicksand Fallback"`, `src: local("Arial")` with `size-adjust`/`ascent-override`/`descent-override`), and `.fonts-pending` **deleted**. Text paints immediately in an Arial re-metricked to occupy exactly Quicksand's space, then the real font swaps in without moving anything. This is what Figma ships in production as `figmaSans Fallback`, and what `next/font` and Astro's own fonts API generate.

- **Verified directly, not inferred**: forcing the fallback and re-measuring 14 headings/paragraphs/buttons gives **0px** max height delta and **0px** max top delta, against **24px** for unadjusted Arial. Vertical layout is identical, which is what CLS is made of.
- **Values are baked, not computed at build time.** `@capsizecss/unpack` is *Astro's* dependency, not ours, so building on it would mean depending on a transitive package. The frontmatter comment carries the exact recompute one-liner; rerun it only if the font files change.
- **One fallback face per weight**, not the single face most tools emit: only `xWidthAvg` differs across weights (465/481/489), so a lone 400-derived fallback leaves bold text mismatched.
- ⚠ **Exact on Windows and macOS only.** Android has no Arial, aliases `local("Arial")` to Roboto, so that `@font-face` fails to match and those visitors fall through to the unadjusted stack. Better than before, but not shift-free.
- **`USE_CUSTOM_FONT` is the switch**, and is currently `false` (see above). Flipping it drops or restores the `@font-face` rules, the metrics-matched fallback and Quicksand's place in the stack together — that is how the font's cost was measured, and it is how to measure it again.
- **The system stack is now a real one**, not the two-name afterthought it was while it only ever showed for a moment: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`. It is the site's actual typeface while the flag is off, so it is worth keeping good.

**The fonts are deliberately NOT preloaded any more, and that inversion is the non-obvious part.** Preloading was right while text waited for the font. Now nothing waits, so `<link rel=preload>` only competes with the HTML, CSS and hero image for a narrow pipe. Measured at 700kbps, 3 runs each: preloading costs **~470ms of FCP site-wide** (1,570ms vs 1,100ms) and up to **46% of LCP on `/shop/`** (3,507ms vs 1,896ms), buying only a ~600ms earlier swap. **`fetchpriority="low"` was tried and changes nothing** — FCP stayed at ~1,570ms, so it is the request existing at all, not its priority. Restoring them is putting three `<link>` tags back where the comment says.

**Net effect of the metrics-matched fallback** (700kbps/300ms, cold cache, 3 runs, median) — *these compare `.fonts-pending` against the metrics-matched fallback, both with the custom font on. They are the numbers to reach for when the flag goes back to `true`, not a description of the site as it stands:*

| | before | after |
|---|---|---|
| `/about/` LCP (390px) | 2,234ms | **1,080ms** |
| `/about/` LCP (1280px) | 2,306ms | **1,052ms** |
| `/shop/` LCP (390px) | 3,746ms | **1,896ms** |
| `/shop/` LCP (1280px) | 6,882ms | **5,232ms** |
| FCP (site-wide) | ~1,570ms | **~1,100ms** |
| `/about/` CLS (1280px) | 0.0177 | **0.0036** |

⚠ **One page got worse, and it is the homepage: CLS 0.026 → 0.045 at 1280px.** Both are inside the "good" band (<0.1), and the shift is not new — it was always there, but `.fonts-pending` made the text transparent while it happened, so it was masked rather than prevented. Now it is visible and counted.
- **The cause is exact: `.hero h1 { max-width: 20ch }` sits precisely on a wrap boundary.** The headline is 3 lines in Quicksand and **4** in the fallback, so the hero grows 60px and everything below it moves. `ch` is a font-relative unit (the width of "0"), and `size-adjust` matches *average* character width, not that glyph — so `ch` is **not** preserved by a metrics-matched fallback. The hero paragraph is unaffected (79px in both); it is the `<h1>` alone.
- **`21ch` fixes it completely** — 3 lines in both fonts at every width from 390px to 1440px, verified. **Not applied, because it changes where the headline breaks**: `20ch` gives "…Together, / we are the change." while `21ch` gives "…Together, we / are the change.", splitting the payoff phrase. That is a typographic decision on Kerry's visible copy, not a perf fix.
  - **Dormant while `USE_CUSTOM_FONT` is `false`** — with no swap there is nothing to shift, and measured CLS is 0. It comes straight back the moment the custom font does, so re-read this before flipping the flag rather than after.
- **Any `ch`-based `max-width` on large display text has this bug**; there are ~20 across the site, but only the homepage `<h1>` is near enough to a boundary to flip.

## Above-the-fold images were all `loading="lazy"` (fixed 2026-08-22)
Found by reading the Cloudflare Web Analytics **Core Web Vitals** export for 21–22 Aug (`Analytics _ Web analytics _ …Cloudflare.pdf`, kept outside the repo). It reported **LCP P90/P99 = 3,636ms** and named the element outright: `html>body>main>section.hero.hero-photo>div.blur-up.hero-bg>img.is-loaded`, i.e. the homepage mural. **Astro's `<Image>` defaults to `loading="lazy"` and nothing in `src/` had ever overridden it**, so every image on the site was lazy — including each page's hero and the header logo, which is in the viewport on all 27 pages.

A lazy LCP image is self-defeating twice over: the browser will not queue it until layout has proved it is in the viewport, and it is then fetched at low priority behind everything already in flight. `loading="eager"` + `fetchpriority="high"` on the three genuinely above-the-fold heroes (`/`, `/shop/`, `/contact/`) and `loading="eager"` alone on the header logo. Measured over a rebuilt `dist` on both branches, cold cache, 700kbps/300ms, 2–3 runs each — **LCP improved on every page tested, by 22–52%**: `/` 8.7s→6.2s (390px) and 14.7s→8.3s (1280px), `/shop/` 6.7s→3.7s, `/contact/` 5.2s→2.5s, `/about/` 3.0s→2.2s (that last one moved purely from the logo).

- **Which images: measured, not guessed.** Only `/`, `/shop/` and `/contact/` have an image in the initial viewport at *both* 390px and 1280px. `/about/`, `/our-work/` and `/get-involved/` have none — their first image is 1,600–2,200px down. **`/donate/`'s goods tiles are above the fold and were deliberately left lazy**: there are six, each only 247×185, none is ever the LCP element, and six eager requests would compete with the things that are.
- ⚠ **`fetchpriority="high"` is reserved for the one LCP image per page.** Marking several defeats the point — priority is relative. The logo is eager but not high for exactly this reason.
- **Do not "fix" the below-the-fold images to match.** Lazy is right for them; that is the default working as intended.
- **Beware the measurement trap that nearly inverted this conclusion.** A first pass reported the *baseline* homepage LCP as a healthy 2.2s (the `<h1>`) and the fix as a regression to 6.2s. That was an artifact: the observation window closed before the lazy image had ever arrived, so the image was never counted and the H1 stood in as LCP. **Wait ~15s per run** — long enough that the un-optimised page's image lands — or the lazy build looks better than it is.

**CLS: the same report named `#primary-nav` and `.cart-toggle`, and one of the two causes is fixed.** The header rendered at 66px the moment the brand had parsed, then grew to 76px when `.donate-cta` (52px, the tallest child) parsed a beat later — moving the brand and the whole nav down 4px on every page. `.header-inner` now carries `min-height: calc(52px + var(--space-3) * 2)`. **This is the identical bug the ≤760px rule had already fixed with a fixed height** (see its comment about the Donate button being taller than the logo); it had simply never been applied to the desktop row.
- ⚠ **`min-height` leaks into the mobile rule and beats its `height`** — it made the 64px mobile bar render at 76px. The ≤760px block resets `min-height: 0` alongside the padding it already zeroes for the same cascade reason. Verified before/after at nine widths from 390px to 1440px: header height is **identical at every one**, so this changes only the height the row *starts* at.
- **The remaining CLS contributor is the font swap, and it is not fixed.** ~0.019 on `/` and ~0.016 on `/about/` land at 2.2–2.4s, exactly when `.fonts-pending` is removed, as body text reflows by about one line. The standard fix is a metrics-matched fallback `@font-face` (`size-adjust`/`ascent-override`) so the fallback occupies Quicksand's space and the swap costs no reflow — it would *not* change the `.fonts-pending` design, only stop it shifting. Left undone deliberately: it affects every glyph on the site and wants its own before/after pass.
- **Don't read the before/after CLS numbers as a regression.** The baseline measures 0 on several pages only because the lazy image arrived so late that everything else had already settled — calm bought by the LCP failure. Post-fix values are all still inside the "good" band (worst 0.026 against a 0.1 threshold).

**Unrelated thing the width sweep turned up, not fixed:** between 761px and ~1085px the header wraps to **152px, and to 219px below ~850px** — the nav drops onto its own line, then the row splits again. It renders acceptably (screenshotted at 820px and 1000px), but `--header-height` is keyed to none of these, and every hero/section offset calc()s off it. A responsive-design question rather than a perf one, so it is flagged, not changed.
- **Half of that is fixed (2026-09-07): the variable no longer lies about the single-row height.** It said `71px` against an actual **76px**, so everything keyed off it sat 5px too high — visibly, the update page's sticky contents bar parked 5px below the header with content scrolling through the gap. It is now `calc(52px + var(--space-3) * 2)`, derived from the same parts as the row (the 52px Donate control plus the header's own padding), and `.header-inner`'s `min-height` uses the variable rather than repeating the sum, so the two cannot drift apart again. Verified by resolving the variable in a browser: 64px against a 64px header at 390px, 76px against 76px at 1280. **The wrap band between 761 and ~1085px is still unaddressed** — no single value can be right there.

## ⚠ Link prefetching is OFF — it was blanking pages in Safari (2026-09-07)

**Do not turn `prefetch` back on without reading this.** It caused pages to arrive **blank in Safari
with a download bar offering `document.txt`** — on macOS, on iOS, and in iOS Chrome, which is WebKit
too. Reproduced on `/contact/` against a live deploy; gone after prefetch was removed, and not seen
since.

**The mechanism, and why it is Safari-only.** Astro's prefetch has two paths. Where
`link.relList.supports("prefetch")` is true — Chrome, Firefox — it injects `<link rel="prefetch">`.
Where it is false, which is **exactly Safari**, it falls back to a bare
`fetch(url, {priority:"low"})` (see `prefetch()` in `node_modules/astro/dist/prefetch/index.js`; on a
static build `internalFetchHeaders` is `{}`, so no headers are added). That populates the HTTP cache,
and Safari reusing such an entry for a *navigation* produces the blank page.

**Every symptom fits, and each one is a diagnostic:**
- Safari only. Chrome and Firefox take the other branch and were never affected.
- Only on **clicked links**, never a typed URL — typing does not consume the prefetched entry.
- Only **some** pages: only the ones actually prefetched.
- Server headers are correct. Checked against production: every page returns `text/html; charset=UTF-8`.
- **A reload cures it permanently for that URL**, which is why it stops reproducing. The reload
  replaces the poisoned entry with a real navigation response.
- **A deploy also cures it**, because new content hashes discard the cached entries. This is what made
  it so hard to reproduce, and it is why the A/B has to be *reproduce right after a deploy, then fail
  to reproduce right after the next one*.
- **Playwright's WebKit does not reproduce it**, against production or locally. Only real Safari does.

**What it cost to remove:** very little. The `immutable` asset caching added in August had already
undercut most of prefetch's benefit, and this is a small static site. Blank pages on every Apple
device was never a fair trade.

### Historical: `prefetch: true` on its own prefetches nothing (fixed 2026-08-13, now moot)
Reported as "other pages still load lazily when I tap through from home on my phone", against a config that already said `prefetch: true` and a commit titled "Enable hover prefetch". **It had never prefetched a single link, on any device** — the flag only ships the prefetch *runtime*; it opts no links in. In Astro's `elMatchesStrategy` (`node_modules/astro/dist/prefetch/index.js`) a link matches only if it carries `data-astro-prefetch` **or** `prefetchAll` is on, and `prefetchAll` defaults to `false`. There were no such attributes anywhere in `src/`, so every link failed every strategy. Confirmed in the built bundle: the injected constants were `undefined`, falling through to `prefetchAll = false` / `defaultStrategy = "hover"`.

**The tell that this is the failure mode, not a slow network: nothing changes on desktop either.** Verify at the bundle, never at the config line — `grep -o "prefetchAll??[^,]*" dist/_astro/page.*.js` shows only the unchanged *fallback* expression and looks identical either way; the real values are the bare initialisers near the top of that module (``r=!0,i=`viewport` `` when set, `undefined` when not).

Now `prefetch: { prefetchAll: true, defaultStrategy: 'viewport' }`. Two things worth not undoing:
- **`viewport`, not the `hover` default.** `hover` is pointer-only; on a touch device it can at best fire on the tap that is already navigating, which is why this was noticed on a phone.
- **The six nav links in `Layout.astro` additionally carry `data-astro-prefetch="load"`, and need it.** Under 760px the nav is `translateY(-100%)` behind the hamburger, so an IntersectionObserver never sees it — measured at 390px it sits at `top: -379px`, `visibility: hidden`. `viewport` alone would therefore have skipped the primary nav on exactly the device the complaint came from. `load` ignores position and fetches at idle. Affordable because it is the *fixed* nav: ~10KB gzipped × 5–6 docs, less than one hero photo, and the same six on every page so they are cache hits after the first.

Astro skips prefetch entirely when the browser reports Save-Data or a 2g connection, so this stays polite on poor connections; Netlify bandwidth (20 credits/GB) stays noise at this traffic. **This is still a static MPA with no `ClientRouter`** — prefetch removes the blocking HTML round-trip, it does not make navigation SPA-instant. ~~View transitions are the next lever and are a per-page behavioural change, so they need the user's sign-off, not a quiet add.~~ **Done 2026-08-27, and the premise was half wrong** — they turned out to need no per-page change at all, because the *cross-document* form is two lines of CSS rather than `ClientRouter`. See the section below.

## The page-switch flash — two causes, only one of them a bug (fixed 2026-08-27)
Reported as: with DevTools open and the CPU throttled, elements appear in sequence from the header
downwards and the content arrives after a delay, which "doesn't feel very server-rendered". Measured
before changing anything — `/` → `/about/` at 6× CPU throttle, 150ms latency, warm assets:

```
376ms  first contentful paint    ← text is up
408ms  <h1> becomes the LCP candidate
540ms  first image's onload fires
824ms  image finishes fading in, becomes LCP
```

**The top-down reveal is not a bug and was deliberately not "fixed".** That is the browser painting
HTML as it parses it, which is what server-rendered *is*; a throttled CPU only stretches it into
something you can watch. Two other things were real, and they are independent — fixing either alone
leaves half the symptom.

### 1. The blank frame between documents — `@view-transition`
No `ClientRouter`, so every navigation tears down one document and builds another. Chrome holds the
outgoing page's last painted frame, but only briefly; at 376ms-to-FCP this site sits right on that
budget, and past it the browser shows blank before the parse-time reveal begins. That blank frame is
what reads as a flash.

`@view-transition { navigation: auto; }` in `Layout.astro`'s global block makes the browser snapshot
the old page, hold it, and cross-fade into the new one — so the reveal happens *behind* the
transition. **No JavaScript, no `ClientRouter`, no per-page changes**, and both documents opt in
automatically since every page renders through this layout.
- ~~**Deliberately not Astro's `<ClientRouter />`.**~~ **Adopted 17 October** - see "ClientRouter:
  pages swap in place". Original note: That swaps documents in JS and would need every
  inline script on the site re-examined for re-run semantics — `Masonry.astro` resolves its grid
  through `document.currentScript.previousElementSibling` at parse time, `index.astro` attaches
  scroll handlers, `our-work.astro` arms the CAST animation once per load. The CSS at-rule gets most
  of the effect and touches none of it.
- **Suppressed under `prefers-reduced-motion`** via a nested `@view-transition { navigation: none }`.
  Verified both ways: `pagereveal` fires with `viewTransition` **ACTIVE** normally and **null** under
  reduced motion. Confirm it that way rather than by eye — the at-rule is silently ignored by
  browsers without support, so "looks the same" tells you nothing about whether it is on.
- **It hides the seam; it does not make anything faster**, and it does nothing for (2) below.
- ⚠ **It also made an existing header reflow visible, which is worth knowing before blaming the
  at-rule.** Reported as the nav jumping ~200px right and settling. Cause: `.brand` carried
  `margin-right: auto`, absorbing *all* the header row's slack, so the nav's x depended on siblings
  the parser had not reached — Astro injects its island bootstrap (inline `<style>` + two inline
  `<script>`, ~1.8KB) at the page's first island, `<CartWidget>`, which sits between the nav and the
  Donate button, and **inline scripts block the parser**. So brand + nav painted before the cart and
  Donate existed. Measured: Status paints at x=593.5, settles at x=387.1. Fixed 2026-08-27 by moving
  the slack *after* the nav (`.brand{margin-right:0}` + `.cart-toggle{margin-left:auto}`), scoped to
  `min-width: 761px` — **below that the nav is `position: absolute` and the brand's auto margin is
  the only thing holding Donate/cart/hamburger at the right edge.** Verified at nine widths from 390
  to 1440: jump 0 everywhere, header height identical, no new overflow. Cost is a constant 60.3px
  leftward shift of the nav at ≥1100px.
  - **The tell that this class of bug is not network-bound**: the whole header is in the first chunk
    of HTML, so throttling the connection changes nothing and only CPU throttling reproduces it.
- The default is a **full-page** cross-fade, so the fixed header fades along with everything else. A
  `view-transition-name` on the header would hold it steady — that is a design decision, not applied.

### 2. Above-the-fold images were gated behind a JS `load` event
`.blur-up img`, `.figure img` and `.goods-tile-img` all start at `opacity: 0` and wait for an inline
`onload="this.classList.add('is-loaded')"` before fading in over 400ms. For a hero that is the LCP
element this is self-defeating twice: an element at opacity 0 has not been painted, so **the LCP
cannot be recorded until the fade finishes**, and the reader sees copy sitting above empty image
wells for the whole gap — the ~450ms visible in the trace above.

```css
.blur-up img[loading="eager"],
.figure img[loading="eager"],
.goods-tile-img[loading="eager"] { opacity: 1; transition: none; }
```

- **Keyed on `loading="eager"`, not on per-page classes.** That attribute already marks the four
  images this site treats as in the initial viewport (see "Above-the-fold images" above), so one
  attribute does both jobs and a newly-added hero cannot quietly miss this. `.goods-tile-img` has no
  eager member today and is included anyway, so the rule reads as a policy rather than two one-offs.
- ⚠ **The `onload` attributes must stay**, even though the class no longer changes any opacity:
  `.shimmer-up:has(img.is-loaded)` is what stops the shimmer animation. Removing them as now-dead
  code would leave it animating forever behind a fully loaded image.
- **What replaces the fade was already being drawn underneath** — `.blur-up` carries the Sanity LQIP
  as a `background-image`, `.shimmer-up` the placeholder shimmer for local images that have none. The
  honest trade: the real image now arrives as a cut rather than a fade. Below the fold the fade is
  unobtrusive and **stays** — do not "make it consistent".
- **Measured: `/` LCP 2,600ms → 1,832ms (−30%)** at 6× CPU / 1.5Mbps / 150ms, median of 3.
  ⚠ **`/shop/` is NOT measured.** The same run reported 1,308ms → 1,896ms, which contradicts the
  mechanism, and the baseline server's FCP was ~240ms slower on *both* pages — pointing at server
  warm-up, not at the CSS. The interleaved re-run that would have settled it was not completed.
  Treat that figure as unknown rather than as a regression, and if it is ever re-run: **interleave
  A/B/A/B, warm both servers first, and use a ≥15s window** — the same trap already documented for
  the lazy-image work, where a short window let the `<h1>` stand in as LCP.


## The 2 September 2026 review, and where its decisions live
Minutes: `docs/meeting-notes/2026-09-02-website-review-shmiley.md` (speaker mapping and transcript
caveats are kept separately in `2026-09-02-transcript-notes.md`, since they are working notes rather
than something the client should read).

**Ten decisions.** The ones that changed the site: Shmiley stays in the background and the shop is
branded Souper Troopers; the homepage and the site generally carry too much copy; Get Involved is
organised by audience; the header CTA becomes Donate/Shop; the shop says where the money goes.

⚠ **Two things not to re-litigate from the transcript alone:**
- **Adrian and Brad were not asking for the same thing.** Adrian wants less text ("people don't like
  to read"). Brad said the opposite of deletion — *"I don't know if you need to remove. I'm not saying
  remove"* — his fix is sequencing. The drop-downs and the hero video satisfy both, which is why they
  landed fastest.
- **Kerry's written answer on Shmiley (1 September) differs from the call's conclusion the next day.**
  She asked for a Shmiley page with its own look and its own about; the call decided Shmiley should
  not be surfaced at all. The call is later and supersedes, and `q11` carries a note asking her to
  confirm. `/shmiley-decision` was updated to record the outcome — it had been arguing *for* what the
  call decided against.

**A larger question opened and is unresolved:** whether the site should lead with *Souper Troopers* or
*the Humanity Hub*, prompted by Shan finding that research and AI scans read the organisation as a
**food scheme** rather than the service centre it is. Hilton's condition: no change without unanimous
board agreement. The copy-side half was actioned immediately — "Humanity Hub" and "service centre" now
appear in titles, descriptions, the NGO structured data (as `location`, deliberately **not**
`alternateName`, which would take a side on the naming question) and `llms.txt`. It had previously
appeared 19 times in body copy and **zero times** in any of those places.

## The 21 September 2026 review
Minutes: `docs/meeting-notes/2026-09-21-website-review.md`; speaker mapping and mis-hearings in
`2026-09-21-transcript-notes.md`.

⚠ **The transcript file one level up is now the 21 September recording — it overwrote the 2 September
one.** That meeting survives only as its minutes and notes. Rename the next transcript on arrival.

**The thing that outranks the website: the Hub's landlord is selling the building.** For-sale sign up
on the day, R5.75m, lease to February, Kerry hunting an aligned buyer; a donation towards it can
carry a Section 18A certificate. **If the address ever changes it is a coordinated edit** —
`src/lib/address.ts`, the `PostalAddress` in the NGO block, the contact page, `/google-listing` and
the real Google profile. A building-appeal page is possible but unscoped; don't start one unasked.

What changes what we build:
- **The Humanity Hub goes to Kerry's board on 28 September** — see that section below.
- **The shop needs restructuring**, and it is the largest outstanding piece of work. Keep the
  variations visible (the review liked it over the old dropdown) but **name them properly** ("African
  Worry Doll — General Female"); **a carousel per variation** rather than one mixed photo; ⚠ say
  plainly that **each doll is handmade and will not match the photo** — Kerry: *"you're placing an
  order for the variation and not what it looks like"*; add a **custom option** (higher price,
  minimum ~10, routed to a contact form); add **"wholesale by appointment"** contact routing to a
  team member, with **no price list on the site**. Seasonal/topical banner and photos of the dolls
  *in use* were both asked for.
- **The site is too dark** (Adrian). Try **light tints with dark text**, or a coloured tint, on image
  cards - the opposite of what every banner does today. ⚠ Any such change needs the measured contrast
  check re-run (`tint2.mjs` pattern), since it inverts the assumption those stops were tuned under.
- **The homepage is still the least resolved page**, and the "three pillars" need re-deciding; `q28`
  carries a draft. Kerry floated a big, obvious "how to get involved" on it.
  **Draft built 2026-09-24** for the 30 September call - see "Homepage: three pillars, then how to
  get involved" below.
- **Media is the real unblocker.** Shan has reshot the products and says everything is on the Drive
  (`Events`, `Mix`, `Products`); we only see uploads to 14 August, so that needs reconciling. Brad
  has started the video (rough cut, shot with Shan) and has **drone footage of the building**.
- **The partner list is out of date** — Kerry to say which to remove; Woolworths still not confirmed.
- **Fonts stay off.** Kerry asked, Stephen explained the swap, Kerry: *"I'm not attached to it."*
- **No hard deadline.** World Homeless Day is dropped; "before the end of the year"; two more review
  rounds, then consider switching the domain. Hilton: *"the cost of perfection is prohibitive."*
- ~~**Adrian cannot get into `/request-for-comment`**~~ **Done, 2026-09-24** - the user set up his login
  and helped him in; it is live. Nothing to follow up, and don't ask the user about it again.
- **Worry Dolls restructured on 2026-09-24** — see "The Worry Dolls, by variation" below.
- Next meeting **Wednesday 30 September, 16:00**. Include Hilton on emails; the last one missed him.

## The 30 September 2026 review
Minutes: `docs/meeting-notes/2026-09-30-website-review.md`; Friday's agenda in
`2026-10-02-agenda.md`. Transcript one level up, under a **new** name
(`..._otter_ai_transcript.txt`, speakers named), so the 21 September file survives.
- The meeting was taken over by the building. **Soft launch agreed** (just repoint the address, no
  announcement); Adrian suggested Monday 5 October. **Next meeting Friday 2 October, 11:30.**
- **New urgent work: a "Save our Hub" campaign** - a fixed homepage button (no pop-ups) to a
  dedicated page, target ~R6m, optional running total, a match-funding mechanism built but hidden
  until a match is in writing. **Not BackaBuddy** (Kerry wants to own it). Donations must be
  **identifiable** (who gave what) and ring-fenced from general donations; how the money is held
  (separate account vs reference + ledger, 18A or not) waits on Kerry's treasurer, board and legal.
- ⚠ Kerry called the building sale sensitive and not in writing; **keep sale details out of this
  public repo** (the minutes deliberately omit them).
- **Drafted the same day, on `dev`**: `src/pages/save-our-hub.astro` and a red band under the homepage
  hero (black on `--st-red`, 5.2:1). All switches in `src/lib/campaign.ts`: `live` (band off on live
  builds; page `noindex` and excluded from the sitemap in `astro.config.mjs` until then - but always
  built, so it can be reviewed at its URL), `target`/`raised`/`raisedOn` (bar shows once a target is
  set; updated by hand), `match`. Donations are tagged three ways: EFT reference `HUB` + surname,
  PayFast `item_name` "Save our Hub", and a **Netlify Form `save-our-hub`** (name, contact, amount,
  route, 18A) - ⚠ **that form needs its own notification address in Netlify** before go-live. Copy
  awaiting Kerry: every line, the 18A offer, and "if the building is secured another way".
- **The band is `src/components/HubAppeal.astro`, on the homepage, Donate and Get Involved** (straight after each `PhotoHero`), with a small photo of the Hub on its left, cropped to a heart (a CSS `mask` with an inline SVG heart; the drop shadow sits on a wrapper, since a filter on the masked image is cut off by its own mask). Decorative, `alt=""`; 86×80, 76×71 on phones. **The heart spills out of the band** (`margin-block: -18px`, `z-index: 1`), so a laptop band is 68px (was 104), set by the words, with the heart 6px over each edge; on phones the three lines of text are taller than the heart, so it sits inside. **Tried and reverted on 30 September, at the user's call** (in git history if wanted): a 1.45× zoom to cut the sky; three hearts with three different photos; one photo seen through three, then five, scattered hearts; and a broken heart (two tilted halves either side of a jagged crack, commit `9ab5b5e`). The single plain heart won. It sits flush under the hero: a negative top margin equal to `main`'s section gap
  (`--space-16`, `--space-12` at ≤700px). Change the gap and this must follow.

## The 2 October 2026 review
Minutes: `docs/meeting-notes/2026-10-02-website-review.md`. Transcript one level up
(`..._otter_ai_transcript_2026_10_02.txt`). Next meeting **Friday 9 October, 11:30**; from 14 October,
16:00 SA time.
- ⚠ **The building**: Kerry gave a confidential update - keep it out of this public repo. For the site:
  the "for sale" framing no longer fits, **Save our Hub stays hidden** (`q48` on hold), and the page
  may come back as a rent/services or match-funding campaign.
- **The name is decided for now**: the board is happy with "The Humanity Hub by Souper Troopers"
  (`q29` settled); soupertroopers.org stays. The Henley MBA project (Oct-Nov) may refine it. The
  **logo is open** (`q49`: Shan would use the Hub logo alone, Kerry wants the Souper Troopers link
  visible) and the **Hub's colour is purple** - Shan blends purple and teal.
- **Soft launch, aiming for Monday 5 October** (`q45` settled). Kerry wants off Webtimes, but they run
  the email: keep a month or two of overlap. Kerry isn't waiting on Webtimes for anything.
- **Done the same day, on `dev`**: Jake Gluckman (resigned) and Sidney's story (Sidney has passed
  away; never use his image) **unpublished in Sanity** - drafts kept. Jake's name taken out of the
  Reconnection Workshop copy on Get Involved and Corporate partnership; `q50` asks whether the
  workshops continue. The homepage hero is **full-height again** (`min-height: 100svh`, words centred
  on laptops, at the foot on phones), which also replaces the 30 September per-width floors; it now
  shares the inner heroes' 12% overhang and 0.1 parallax (at 35% the mural was blown up to close-up
  wall). The mural's "Super Troopers" lettering falls outside the frame at both widths; Shan will send
  a better photo with faces. Hero contrast re-run: 1,224 lines, none failing (home worst 4.69:1). On
  doll pages the handmade note moved **under Add to cart**.
- **New SnapScan link, 2 October** (from Caryn, via Kerry on WhatsApp): `https://pos.snapscan.io/qr/Xsl1oJaQ`,
  which also takes **card and Apple Pay**. It replaced `…/qr/V0w6Ewn7` on Donate and Save our Hub, and
  `src/assets/images/pay/snapscan-qr.png` is SnapScan's own code for it, downloaded from
  `https://pos.snapscan.io/qr/Xsl1oJaQ.png?snap_code_size=960` (served at 500px; the page title reads
  "SnapScan | Souper Troopers"). Re-download the same way if the link ever changes - a QR left
  pointing at the old link would take payments the old way without anyone noticing.
- **The header logo is the Humanity Hub's purple house since 2 October** (`src/assets/images/humanity-hub-logo.png`,
  250x264, trimmed from `Branding/HUMANITY HUB LOGO_1.png` - 9494px tall, so never ship the original).
  The words stay beside it: the logo's own lettering is ~7px tall at 44px and unreadable. "by Souper
  Troopers" is the **light teal** (`--st-teal-light`): the brand teal measured 4.18-4.45:1 over the hero
  photos where the header wraps (768-900px). Hero contrast after: 1,224 lines, none failing. The
  Souper Troopers logo is still the NGO logo in the structured data, the favicon and the share card.
  ⚠ On phones the logo stands alone, so the header no longer says Souper Troopers there. **Purple
  primary buttons were tried and turned down by the user the same day** - buttons stay teal. The Hub
  purple measures `#8156a4` (white on it 5.53:1, black only 3.80:1) if it's wanted again.
- **Homepage hero words at the foot on every width** (2 October, later): on laptops, centred words ran
  across Mandela's mouth and chin. On landscape screens (`min-width: 761px` and
  `min-aspect-ratio: 1/1`) the mural is also slid right (`object-position: 8% 30%`) so the face sits
  clear of the words; portrait tablets keep the centred crop - the offset pushed the face out of
  frame at 820x1180. Contrast after: 1,224 lines, none failing (home worst body 5.31:1).
- ⚠ **Superseded 8 October: the header Shop button is Hub purple** (see "Shan's list of changes"). **Header Shop button filled white since 2 October** (Adrian: both buttons should catch the eye; the
  outline didn't). Option A, both teal with a dark Hub-purple Shop label (5.01:1), read as one double
  button and looked muddy, so white it is: ink label 15.5:1, hover pale teal `#dff2f5` (13.45:1), the
  current-page underline teal-dark (4.52:1 on white; the brand teal is 2.76:1). Same 44px height,
  header 69px on laptops and 65px on phones, as before.
- **Worry doll pages, later on 2 October**: a last carousel slide carries the legend, word for word
  from Shan's Sanity description ("The dolls are meant to be whispered to and tucked under a pillow
  to carry away worries.") plus "Each doll comes mounted on a card." (Shan, on the call) - same box as
  the photos, warm off-white `#f6f1e7`; worry-dolls only (`legendSlide`), counted by the existing
  controls. The handmade note gained "Or choose your own at the Humanity Hub, by appointment." (Kerry's
  point; linked to Contact). The **footer** has more room (padding 40/32px, 24px between rows).
- **Speed, measured for Adrian (2 October, live site, phone: 4x CPU, 1.6Mbps / 150ms, cold cache,
  median of 3)**: LCP `/` 1.21s, `/shop/` 1.32s, `/donate/` 1.28s, `/about/` 1.29s; CLS 0 on all four;
  homepage ~250KB, the most of the four.
- **Still to do** (from the call): Taz's title, the decluttered partner list, team photos and Shan's
  image swaps (asked for in the user's DM).

## The 9 October 2026 review
Minutes: `docs/meeting-notes/2026-10-09-website-review.md`. Stephen and Shan absent; nothing new for
us. Soft launch Monday 12 October confirmed. **Once live, WhatsApp Kerry and Hilton** - Hilton calls
the Woolworths contact only after launch. Building update confidential again (out of this repo); the
address doesn't change and Save our Hub stays hidden. A match-funding campaign may follow Kerry's
Monday fundraising workshop - wait for her brief. **Next website meeting: Wednesday 21 October,
16:00.**

## Shan's list of changes, 8 October 2026
Shan sent `Website changes_ The Humanity Hub.pdf` (one level up, outside the repo). The user's rule
for it: **Shan's instructions trump ours**; where the list was ambiguous we took the recommendation
given to the user, and the user will list anything they disagree with afterwards.
- **"The Humanity Hub", capital T, everywhere** (code and Sanity). The legal/registered name, page
  titles' "- Souper Troopers" suffix and the NGO structured data stay Souper Troopers. The footer's
  name beside the address is The Humanity Hub. The footer email stays manager@ until Shan confirms
  info@ with Kerry (a WhatsApp number is to come).
- **Hub purple is back, for the shop and Send message only.** Tokens `--hub-purple: #8156a4` (white
  5.53:1) and `--hub-purple-dark: #6a4589` (hover, 7.43:1) in `Layout.astro`; `.btn-purple` (white
  label) on Add to cart, Order this, Contact's Send message, and the header's Shop pill (purple
  fill, white current-page underline). Donate and every other `.btn-primary` stay teal: teal gives,
  purple shops or asks. The user had turned down all-purple primary buttons on 2 October; this is
  narrower, and Shan asked for exactly these. Who We Are's "mission" is purple with no glow
  (`.mission-word`); the homepage's yellow "human" glow is untouched.
- **Homepage**: the hero is `hub-candid-workshop.jpg` (Shan's `Content/Home/Candid Workshop in Warm
  Light.png`, 1448px - soft on big screens; `q51` asks for the original and whether it was edited).
  The mural's landscape offset rule went with the mural; the mural file stays (it's the share card).
  CAST pillar is `hub-cast-8701.jpg`. A new white **impact band** ("Our impact") after the pillars
  reads `impactStat` with `page: "home"`: 1,800+ People supported, 255+ ID documents secured, 280+
  People supported through skills development (ids `impactStat-home-id-documents`,
  `impactStat-home-skills`). Shan is confirming three more - add them in Sanity, no code needed.
  Donate's 1,700+ became 1,800+ too.
- **Our Work's stats band is gone** (the figures live on the homepage only). Its `impactStat` docs
  with `page: "our-work"` are untouched and unused. Stories: Our Work shows every story **except the
  homepage's lead** (first featured, Odette) - filtered by `_id`. Umar unpublished; Nawaal added
  (`successStory-nawaal`); Gideon's and Odette's lines are Shan's. Documentation card is
  `services/documentation-hub.jpg` (IMG_001); Employment `center top`, Social enterprises
  `right center` (a `position` per service).
- **Who We Are**: Squad paragraph is Shan's first option ("A selected number of individuals...") -
  chosen over "18 people" because a count goes stale. "Products they work with - ... which is sold
  to the public through Shmiley (Pty) Ltd" is Shan's wording, Shmiley named and all. Table tennis
  `center 25%` (bat shows), doll workshop `center 80%`. Team titles: Moeshfieqah "The Humanity Hub,
  Manager", Tasneem "Psychosocial Development Manager", Odette "African Worry Dolls & Troopers
  Coffee Supervisor".
  ⚠ **Portraits: `Content/Portraits/IMG_9877.jpg` is Tasneem, not Odette.** It was put on Odette's
  card (and the homepage quote) on 8 October by guesswork, and corrected the same day once Shan
  uploaded named files (`Odette.png`, `Tass.png`, `Gideon.png`, `Caryn.png`, `Moesh.png`), now on
  all five cards. **Never assign a photo of a person by guessing who it is** - ask. Kerry's new
  portrait is still to come.
- **Partners**: 8 logo partners and 21 supporters unpublished (drafts kept); 15 supporters added
  as names (`supporter-<slug>` ids, no logos yet). "The Angel Network" = the existing "Angel Network
  Cape Town", not added twice.
- **In the news: nothing added.** All three links Shan sent are about the building being for sale
  (People's Post "seeks R6m to secure its home", CapeTalk's Pippa Hudson, Good Things Guy on
  Facebook). Kerry asked on 2 October to keep the building quiet, so they wait on `q53`.
- **Get Involved**: individuals card re-framed (`center 85%`, more hands); companies card is
  `volunteer-day.jpg` (Shan's `1-IMG_9839`), which was the page's hero - so the hero and the
  Volunteer / Donate goods bands moved to `partner-visit.jpg` (zoom 1.7), and Corporate
  partnership's banner became `volunteer-day.jpg` (Shan asked for a change but not to what; `q52`).
  The goods line is Shan's ("Every item helps and you can receive a Section 18A certificate. For more
  info, please email manager@") with no address, so nobody reads it as walk-in. "Help run the Hub"
  and Volunteer's "Organising the Hub itself" card are gone (three ways now, three across).
  Fundraiser and all corporate emails are **kerry@** - this settles the old manager@ vs kerry@ note.
- **Reconnection Workshops paused** (Kerry, `q50`): off Get Involved (card, route link, "book us")
  and Corporate partnership (now "three ways"/"Three shapes", three across), and out of llms.txt.
  Put back from git history if they return.
- **Corporate partnership's opening paragraph is body size** (`.lede` removed) - Shan read the
  larger size as a different font.
- **Contact**: hours are Mon-Thu 7:30am-3:30pm, Fri 7:30am-3pm (`src/lib/opening-hours.ts`, so
  the structured data and the Google listing page follow; `docs/google-business-profile.md`
  updated by hand). "Please book a visit first by emailing manager@soupertroopers.org". Hero is
  `hub-street.jpg` (Shan's `The Humanity Hub IMG.png`, 1460px). `humanity-hub-exterior.jpg` stays
  for Who We Are's cards.
- **Doll legend slide** uses the printed card's wording ("Before you nod off, whisper your
  worries..."). The card's back also says "a team of homeless Troopers" - deliberately not used,
  since Shan's `q17` answer on "homeless" is still ambiguous.
- **Contrast**: 1,114 hero/header lines at 8 widths, none failing (home worst body 4.87:1). The
  check script no longer measures the header Shop label - it's a filled button now, 5.53:1 measured
  directly. ⚠ The first run reported it at 3.69-4.41: the script screenshots 150ms after hiding the
  text, and a label that was still fading read as lighter pixels. Measure filled buttons directly.
- ⚠ **Dev server gotcha, again**: `astro dev` (running since 24 September) had lost `sharp`, so every
  local image 500'd. Restarted on its own (`npx astro dev --port 4321`); `netlify dev` kept proxying.
- Status page: `q50` closed, `q51` answered with a follow-up (originals), new `q52`-`q54`.
- **Shan's replies the same day (q51, q52, q54)**: homepage hero is now `hub-group-workshop.jpg`
  (`Content/Home/Group.jpg`, 1600px, unedited; the 1448px candid file was removed); the building
  photo waits for a retake from the front. Get Involved cards: individuals `individuals-randel.jpg`
  ("Randel and HPE"), companies `partner-meeting.jpg` (`IMG_8418`); Corporate keeps Forvia.
  **WhatsApp 067 872 1593** lives in `src/lib/whatsapp.ts` - Contact's Email us card, the footer,
  the phone FAQ and llms.txt. Shown as WhatsApp only (not known to take calls), so not the Google
  listing's phone number. **Woolworths asked to be mentioned only through MyDifference**: the
  `partner-woolworths` card is unpublished and "the Woolworths Project" is gone from Get Involved,
  Our Work and Corporate partnership (reworded without the name). `q30` closed. Don't reintroduce
  the name anywhere but the MyDifference card.
- **`PhotoHero inset` - the fading banner (8 October, the user's idea, superseding the re-crops in
  the next bullet for these pages).** Above 900px the photo takes the right-hand `inset` share
  (0.64) and is masked to fade into the hero's ink - fully on the left, a little top and bottom -
  so the words sit on near-black, the people are smaller, more of the photo shows and grain is far
  less visible (each pixel is drawn smaller; `sizes` drops to 64vw). Used on **Our Work** (the full
  `support-conversation.jpg`, `center 12%` - lowered from 25% at the user's request; the 20%-cropped copy was deleted), **Get Involved**
  (`partner-visit.jpg`, no zoom, `center 40%`) and **Contact** (`hub-street.jpg`, `center 50%` -
  the 1460px file is now enough). Its own tint: `rgba(24,23,31)` 0.8 -> 0.72 at 62% -> 0.5 at 70%
  -> 0 at 86%; the first try (0.6 at 55%, 0 at 72%) failed where the paragraph ends over the white
  shirt / white wall (2.3:1). Measured: worst body 4.69:1 (Our Work). Phones keep the full-bleed
  photo. Volunteer, Donate goods and Corporate bands are unchanged.
- **`PhotoHero fadeMobile` (phones, up to 760px, 8 October)**: on Who We Are, Our Work and Contact
  the photo sits at the top at near its own shape (header height + 54vw tall, shortened from 66vw
  the same day at the user's request) and fades to ink over its lower half; the words start in the
  fade and run on below (`padding-top: header + 40vw`). ~95% of a 3:2 photo's width shows on a
  390px phone, instead of a ~30% slice. Who We Are's old phone rule (anchor
  bottom-right, scale 1.5x) was removed with it. Tint: header band 0.82, veil 0.15 -> 0.7 into the
  fade. Measured: worst body 4.83 (Our Work). Get Involved and the other pages are unchanged.
- **The phone header shows the logo alone on most pages** (since 2 October): "The Humanity Hub / by
  Souper Troopers" is ~140px and doesn't fit beside Donate, Shop, the cart and the menu at 390px.
  **On the homepage it shows** (8 October, the user) while Donate and Shop are hidden, i.e. until
  the hero's own Donate scrolls out of view - `.hero-has-donate:not(.show-header-donate)
  .brand-name`. Hidden below 340px, where it wouldn't fit beside the cart and menu.
- **CAST on phones (8 October, the user: the dot looked odd)**: the stacked layout (`.stacked`, set
  by the script) has **no travelling dot**, and plays **step by step as each step scrolls into view**
  (`li.on`, an IntersectionObserver per step, `rootMargin -25%` at the bottom) - the line grows down
  to each letter's foot as it's revealed (700ms ease-out). Before, the whole 970px-tall stack ran
  on one timer, mostly off screen, and the dot drifted from the letters' beats. Desktop (the row)
  is unchanged: one timed run with the dot.
- **Get Involved, Donate and the shop landing page** joined `fadeMobile` the same day, so every
  top-level page's banner matches on phones (child, product and order pages keep their slim band).
- **Contact on phones**: the whole photo (`object-fit: contain`, `center 75%`) with its left, right,
  top and foot all fading into the ink - more room either side of the building (the user).
  A first try scaled it to 90%, which showed hard rectangular edges inside the fade.
- **Contact's photo may be slightly squeezed in the file itself** (asked 8 October). The page does
  not distort it (`object-fit: cover`, no transform). In the file, the stop sign - an octagon facing
  the camera - measures ~61x67px, ~10% taller than wide; perspective could explain some of that, so
  it's not proven. The fix is Shan's retake / camera original (`q51`), not code.
- **Homepage on portrait screens** (phones, portrait tablets, `max-aspect-ratio: 1/1`): the photo
  fills only the top 64% of the hero and fades to ink at its foot (mask 50% -> 100%), with the words
  on the fade and the ink below - about 60% of the photo's width shows on a phone instead of a 28%
  slice. `object-position: 72% center` keeps the woman in the pink beanie. Light veil (0.2 -> 0.6);
  the header band is 0.82 here (0.7 failed the nav at 3.95:1 on portrait tablets, where the
  header wraps over the bright ceiling). Measured: worst body 4.97, nav 4.95. (Tried first the same
  day: full-bleed aimed at 88% - the user preferred the fade.) Still a little soft on phones until
  the camera original arrives (`q51`).
- **Banner sharpness and framing (8 October, the user: "low-res and poorly cropped")**. Page banners
  are ~3.8:1 strips (1440x378), so they show ~40% of a 3:2 photo's height. `PhotoHero` now offers
  widths up to **4000px** (was capped at 2400, so every banner was soft on retina). Get Involved's
  `partner-visit.jpg` is rebuilt at 4000px from Shan's 5472px original (`Extra/Images/Events/
  22-IMG_9554.jpg`) and framed at `zoom 1.5`, `center 39%` (was 1.7 / 40%, which upscaled a
  2400px file and cut her face). Our Work uses `support-conversation-hero.jpg`, the same photo
  cropped 20% from the left so the man on the left sits clear of the heading (`center 12%`).
  Contact's `hub-street.jpg` is a 1460px file - it stays soft until Shan's retake (`q51`).
  ⚠ The dev server lost `sharp` again after a component edit; verify image work against
  `npm run build` + `npx astro preview --port 4400` (point the contrast script there by
  swapping the URL).
- ⚠ **`pkill -f "astro dev"` also kills the `npm run dev` group** (`concurrently`'s command line
  contains "astro dev"), taking `netlify dev` and the Studio with it. Restart Astro with
  `npx astro dev stop` then `npx astro dev --port 4321 --background`; if the group did die, restart
  `netlify dev --command 'tail -f /dev/null' --target-port 4321 --no-open` and the Studio by hand.

## LIVE since Monday 12 October 2026
- **"NPO", never "charity" (Shan, 12 October): "we don't use the word charity, we use the word NPO
  or social impact organisation."** Homepage title is now "Souper Troopers - Cape Town NPO for
  homeless people" (her pick of two; the literal "homeless NPO" read as an NPO without a home) and
  its description "A Cape Town NPO for homeless people, based at The Humanity Hub in Woodstock.
  Donate, volunteer or shop with us." Also changed: Who We Are's "A business, not just an NPO",
  Corporate partnership's description and hero line, and llms.txt (which now tells answer engines
  the organisation calls itself an NPO, while still matching "charities" in people's questions).
  Left alone: Google's "Charity" category name on the listing guide, and internal pages. Don't
  write "charity" about Souper Troopers in new copy. (The search-term trade-off - "charity" is the
  more-searched word - was mentioned; the client's wording wins.)
- HostFaddy switched the two records the morning of 12 October (apex A 75.2.60.5, www CNAME
  souper-troopers.netlify.app, both DNS only; email records untouched - checked). Netlify's first
  "Provision certificate" failed ("could not provision a Let's Encrypt certificate") although the
  DNS was correct (no AAAA, no CAA, no DNSSEC, no Netlify DNS zone); **it issued itself within
  ~30 minutes with no change** - if it happens again, wait and retry before touching DNS.
- `launch` was merged into `main` (`31d84fc`) and **`dev` fast-forwarded to it**, so `dev` now
  carries the live settings (indexing on, `site: soupertroopers.org`, `SHOP_CHECKOUT = false`). The
  `launch` branch is finished and was **deleted on 14 October** (local and GitHub, along with the merged
  `fix/safari-blank-page`); publish as before, `dev` -> `main`. Branches now: `dev` (staging), `main`
  (live), and the local-only, unmerged `light-tint` experiment. ⚠ Don't merge an old `dev`
  checkout or the pre-launch config back in.
- Checked live: public pages indexable, canonicals and sitemap on soupertroopers.org, robots.txt
  open with the sitemap line, llms.txt without the pre-launch line, old WordPress addresses 301 to
  their new pages, http -> https, www -> apex, status page 401 without a login, shop shows "Order
  this" with no basket, the Studio's publish function answers on the new address (GET 405,
  preflight 204), and the Studio redeployed from `main`. `souper-troopers.netlify.app` still serves
  the site (canonicals point at soupertroopers.org) - **redirected since the same day**: a forced
  host rule at the top of `public/_redirects` sends every netlify.app page to the same page on
  soupertroopers.org. Branch previews (`dev--souper-troopers.netlify.app`) are a different host and
  unaffected.
- **Still to do after launch**: ~~a test contact-form message and a test email to an
  @soupertroopers.org address~~ (both done 12 October: the user got a reply through each, so the
  contact form's notifications and the domain's email both work after the DNS switch); ~~the Cloudflare Web Analytics site/token for
  soupertroopers.org~~ (done 12 October: token `395b1839…` in `Layout.astro`. ⚠ A newly added Web
  Analytics site's token is rejected - 404 from `cloudflareinsights.com/cdn-cgi/rum` - until
  Cloudflare activates it; one new site stayed rejected for over an hour (its token `f3ebabe5…`
  was published and counted nothing), the next took minutes. **POST-test a token before
  publishing it.** The old preview site was deleted, so pre-launch figures are gone. Kerry and
  Shan are invited as members); submitting the sitemap in Google Search Console (whoever owns the existing
  verification TXT); a look on a real iPhone; live PayFast details then `SHOP_CHECKOUT = true`;
  removing the `mcp__Sanity` allow rule from `.claude/settings.local.json`; keeping Webtimes (email,
  old site) a month or two before deciding; the Sanity organisation transfer.
- **`soupertroopers.org/webmail` redirects to `webmail.soupertroopers.org`** (11 December 2026,
  `public/_redirects`, 302). The old address had worked while the WordPress site was on Webtimes and
  404'd from the launch, so Kerry couldn't reach webmail to set an out-of-office reply. Outlook can't
  set one for these mailboxes (IMAP, not Exchange); webmail's Autoresponders can. Repoint or drop the
  rule when email moves off Webtimes.
- **Netlify hosting stays on the user's personal plan for now, by choice (12 October).** Kerry and
  Shan don't need Netlify access - they publish from the Studio's Publish button, and Netlify team
  members are a Pro feature anyway. Once production deploys slow to comfortably under the Free
  plan's ~20 a month, the plan is: a Netlify account under a charity email address, transfer the
  project to it, Free plan, login in the charity's password manager with the user as one of its
  users, then cancel the user's Personal plan. **A monthly scheduled task checks the deploy rate**
  (`netlify-hosting-handover-check`, 09:00 on the 1st, first run 1 November 2026) and says when it
  looks like the time; delete it once the move is done. Kerry and Shan were invited to Sanity the
  same day.

## `/editing-guide` - how Kerry and Shan update the site (built 12 October 2026)
Asked for by Shan and Kerry after launch, ahead of a walkthrough call. Same family as
`/google-listing`: `noindex`, out of the sitemap, outside the password, listed on `/internal`.
- **It leads with the two Publish buttons** - the document's own Publish (draft -> published) and the
  Studio's "Publish to the website" (the rebuild) - because missing the second is the likeliest
  "it didn't work". Then seven everyday jobs, what isn't in the Studio, and what to do if it goes wrong.
- **Checked against the Studio's own interface text, not memory** (12 October, after the user noted
  past instructions had gone stale). Fixed then: history is in the **⋯ menu → History** (not a clock
  icon), and on the Free plan it keeps only **3 days**; Unpublish sits under **Document actions** beside
  Publish; new items use **Create new document**; photos use **Crop image**. Verify labels the same way
  (grep `studio/node_modules/sanity/lib` for the English strings) rather than describing the UI from memory.
- ⚠ **Field names in it are quoted from `studio/schemaTypes/`** ("Price (R)", "Sold out", "Link to
  the article"...). Rename a field or type there and update the guide in the same change.
- Recommended keeping the status page alongside it (12 October): it is the record of decisions and still
  holds open questions. The guide is for day-to-day edits; the status page is for decisions.

## Shop orders now reach the Hub (built 12 October 2026; checkout switched ON 13 October)
**`SHOP_CHECKOUT = true` since 13 October**, after the second sandbox test on deploy preview 1
delivered the order email to sales@ with the buyer's name and email. The preview PR (#1) is closed.
Still to do: one small real purchase on the live site (not with the PayFast account's own email),
refunded by Caryn; then send Kerry the "how orders work" message.

Found while listing what switching checkout on needs: **a paid order reached nobody.** `payfast-itn`
only wrote to the function logs, and PayFast's own emails named a basket "Shop order (3 items)" with
no list and no options (bracelet word and size, coffee grind). Fixed before going live:
- `create-payfast-payment` sends PayFast an `item_description` ("1 x Gift Tag - India Harris (pack
  of 5) (R85.00); 2 x Bracelets - Souper, adult (R80.00)", ASCII, max 255) and stores the order in
  Netlify Blobs (`shop-orders`, keyed by `m_payment_id`). Shared helpers: `netlify/functions/lib/shop-order.mts`
  (a subfolder, so it isn't deployed as a function).
- `payfast-itn`, on a verified COMPLETE payment, submits the hidden Netlify Form **`shop-order`**
  (declared in `shop/order-confirmed.astro`): buyer name and email (from PayFast), items, amount, an
  amount-vs-basket check, both references. Netlify emails it to that form's notification address.
  Repeat notifications are ignored (`notifiedAt`); if the form post fails the ITN returns 500 so
  PayFast retries.
  - ⚠ **The `shop-order` form needs a notification address in Netlify** (Forms → Form
    notifications), unless the existing one is set to "Any form". Otherwise orders are stored under
    Forms and nobody is told.
- **Checkout is on in local dev and branch previews, off on the live site** until `SHOP_CHECKOUT`
  goes true: `CHECKOUT_ENABLED = SHOP_CHECKOUT || process.env.CONTEXT !== "production"`. Verified: a
  `CONTEXT=production` build has no basket. The functions take their own address **from the
  incoming request** (`siteUrl(request)`, our hosts only, else the live site). ⚠ Not `CONTEXT` /
  `DEPLOY_PRIME_URL`: those are build-time variables and absent when a function runs - the first
  deploy preview sent PayFast the live site's `notify_url` because of it (13 October).
- ⚠ **There is no `dev` branch preview** (checked 12 October: `dev--souper-troopers.netlify.app` is a
  404 and Netlify only lists `main` deploys) - the earlier note saying there was one was wrong. To test
  this end to end, either turn on branch deploys for `dev` (Netlify → Build & deploy → Branches and
  deploy contexts; free) or open a pull request, which gets a free deploy preview.
- Tested locally: the checkout step returns the description and stores the order. **The paid-order
  email is untested** until someone completes a PayFast sandbox payment on the `dev` preview.
- **The sandbox test passed on 13 October** (the user, on deploy preview 1): payment confirmed, order
  recorded with the right item and amount, `notifiedAt` set once. **It exposed one gap: the buyer's
  name and email arrived empty** - PayFast only returns buyer details it was sent. The basket now asks
  for First name, Surname and Email (required, a real `<form>`), `create-payfast-payment` rejects a
  checkout without them (400, message shown in the basket), sends `name_first` / `name_last` /
  `email_address` in PayFast's documented position, and stores them as `order.buyer`, which the order
  email prefers. Blank fields are dropped before signing. The checkout button is Hub purple (was
  green, 2.42:1).
  - ⚠ **PayFast refuses a buyer email that matches the receiving merchant account's email** ("Merchant
    is unable to receive payments from the same account", 400, seen on the second sandbox test). Not a
    site bug: test with a different address (a Gmail `+test` alias works), and don't use the live
    PayFast account's own email for the real test purchase.
- **The test route chosen (13 October): a draft pull request `dev` -> `main`, titled "do not
  merge"**, purely for Netlify's free deploy preview (CONTEXT `deploy-preview`, so checkout is on and
  the functions use the preview's own address). The user makes a sandbox purchase there and checks
  the `shop-order` email reaches sales@. Close the PR afterwards; publishing stays the usual `dev` ->
  `main` fast-forward. Kerry's "how orders work" message is held until payments are switched on.

## The cart drawer's foot is pinned (17 October 2026)
The user's ask: in `CartWidget.svelte` the Total, the buyer form, any error and the collection note
sit in `.cart-footer` at the bottom of the drawer; `.cart-lines` takes the spare height and scrolls
(`flex: 1 1 auto`, `overflow-y: auto`). Total is in the pinned part on purpose, beside Checkout.
The list has a 120px floor, so on a very short screen (a phone on its side) the whole drawer scrolls
instead (its own `overflow-y: auto` stays). Measured: footer 24px off the drawer's foot at 390x844 and
1280x800, with 1 item and with 8.
- **Redesigned the same day (the user):** each `.cart-line` is a soft box (`#f7f6f3`, hairline, 12px
  radius) - name and unit price, then quantity with the **line total** beneath it, then a **bin**
  button (36px, muted ink, red on hover/focus; `aria-label` "Remove <name>"). The header is an **ink
  band** at `--header-height`, full bleed, with "n items", so it lines up with the site header. The
  footer's `margin-top: -1rem` cancels the drawer's gap so the divider sits flush on the list; the
  list's 1rem bottom padding is inside the scroll.
- **Second pass the same day (the user):** each line is a two-row grid - name beside the quantity,
  then unit price beside the **line total on one baseline**. The line total's right edge equals the
  Total figure's (`.cart-total` is inset by the boxes' `--line-pad`; measured equal at 390 and
  1280). The **bin is a 24px white circle hung on the box's top-right corner** (`top/right: -12px`);
  the list has 12px of extra top/right padding with a matching negative right margin, so the circle
  isn't clipped by the list's scroll box, and the drawer has `overflow-x: hidden`. Drawer padding
  halved to 0.75rem. A divider under Total; 0.4rem more above Checkout.
  - **`src/components/FloatingField.svelte`**: the label sits in the field like a placeholder and
    floats above the text when focused or filled (and on `:autofill`). A real `<label for>`, id from
    `$props.id()` (a random id would differ between server and browser). Used for First name, Surname
    and Email. **Outlined style** (the user, same day): floated, the label sits across the top border
    on a white patch, so the field is 42px (was 50); teal-dark while focused. The patch is white
    because the field only lives on the white drawer.
  - **The empty cart is centred in the drawer's height**: the cart icon in a soft purple circle, "Your
    cart is empty", one line built from existing site wording ("made by people the CAST programme has
    supported"), and a purple "Browse the shop" button.
- **The page behind is locked while the cart is open**: an `$effect` sets `overflow: hidden` on
  `<html>` (plus padding for the scrollbar's width where it takes space) and clears both on close.
  Checked: wheel over the page leaves `scrollY` unchanged while open, scrolls again after closing.

## Netlify secrets scanning and the PayFast passphrase (12 October 2026)
The first publish after the live PayFast details went into Netlify **failed on secrets scanning**:
- **The live passphrase was guessable** - text that already appears on every page of the site.
  Netlify refuses to build while a secret value appears in the
  repo or output, and rightly: a guessable passphrase weakens the PayFast account. Kerry is to set a
  long random one in PayFast (given by phone), then it goes into Netlify's Production context. Until
  then Production's `PAYFAST_PASSPHRASE` is left empty, which is safe while `SHOP_CHECKOUT` is false.
  **Never record the passphrase's value here, and don't silence the scan** (`SECRETS_SCAN_OMIT_*`).
- **Live checkout was broken from 13 to 23 October, and nobody noticed until a customer did.** A
  shopper buying 1kg of coffee got PayFast's 400 page. PayFast's page names the cause: first
  "Invalid merchant key" (Production's key didn't belong to the live merchant ID), then, once the key
  was fixed, "Generated signature does not match" (Production's passphrase didn't match PayFast's).
  Stephen corrected both in Netlify on 23 October; each needed a production redeploy; the R65 gift-tag
  test then succeeded. **Ask for the wording on PayFast's error page first** - it diagnoses itself.
  Same day: the 1kg Espresso/Moka Pot was R395 in Sanity, corrected to R435 (all 1kg options, Shan).
- **The old sandbox merchant key sat in `.claude/settings.json`** (four `export PAYFAST_*` permission
  rules from August). Sandbox only, but this repo is public; removed. It remains in git history -
  harmless for a test key.
- Previews had the live merchant key with the sandbox ID and mode (fails safe); should be the
  sandbox key, as in local development.

## Staging: the `dev` branch deploy (14 October 2026)
**`https://dev--souper-troopers.netlify.app`** - Netlify builds it on every push to `dev` (branch
deploys set to "individual branches: dev"; free, not metered). Use it to show the next batch before
publishing; it reads the live Sanity content. `souper-troopers.netlify.app` itself is the live site
under another name (and redirects), so it can't be staging.
- **`src/lib/env.ts` `IS_STAGING`** = Netlify `CONTEXT` set and not "production" (branch deploys and PR
  previews; false locally and live). It adds `noindex` on every page and **`[STAGING - test, please
  ignore]`** at the start of the contact form's `topic` field. (The fixed yellow "Staging - not the
  live site" pill was removed on 10 November at Stephen's request.) Verified with `CONTEXT=branch-deploy`
  and `CONTEXT=production` builds: present on the first, absent on the second.
- Paid orders not on soupertroopers.org get **`[STAGING - test order, sandbox payment, please
  ignore]`** at the start of the order email's `check` line (by request host, in `payfast-itn`).
- **Forms on staging still email the real inboxes** (info@, sales@) - hence the labels.
  `save-our-hub` has no label (hidden page).
- Checkout is on there, in PayFast test mode (the branch-deploy context has the sandbox details).

## Our Work's banner: Shan's "Tasneem and Denim" (14 October 2026)
`src/assets/images/tasneem-denim.jpg` (Drive `Content/Our Work/Banner image/Tasneem and Denim.jpg`,
4000px copy), `center 25%`. The two women sit at the photo's far edges with plain wall between them,
so the shared `inset` fade hid Tasneem behind the words. **Our Work alone drops `inset` and, from
761px, centres the hero words** (`max-width: 23rem`) over the wall with a scoped scrim: dark (0.82)
from 27% to 73% of the width, light (0.15) at the edges so both faces show, plus the homepage's 0.82
header band (the 0.7 one left "by Souper Troopers" at 4.1:1 over the bright top-left). Phones keep
`fadeMobile`. Contrast 74 lines at 8 widths, worst body 5.52:1. `support-conversation.jpg` was deleted
as unused. Same day: Tasneem's name is **"Tasneem Hoosain"** in Sanity (Shan: drop "Fielies").

## The phone menu no longer closes itself on the way to another page (17 October 2026)
Reported on an iPhone as the header "popping" between pages; never reproducible in Chrome or desktop
Safari, with or without throttling, and Reduce Motion did not change it. **Found from a screen
recording** (frames pulled with a Swift/AVFoundation script - no ffmpeg here): tapping a link in the
open phone menu ran `closeNav()`, so the menu began sliding away on the *old* page while the new one
loaded. The iPhone showed that half-closed frame - header row gone, menu jumped up ~64px - for about
0.4s, then snapped back to the open menu for the page-change fade.
- The click handler in `Layout.astro` now closes the menu only for a link to the **same path** (an
  anchor on this page). For any other page the menu stays open until the new page replaces it.
- A `pageshow` listener closes it when a page comes back from the back/forward cache (`persisted`),
  since that page would otherwise reappear with the menu still open.
- Checked in WebKit at iPhone size with the next page held back 1.5s: live site, menu closed while
  waiting; fixed build, menu and header intact while waiting; menu closed after Back.
- ⚠ **That was only half of it.** A second recording showed the real jump: **with the cross-document
  `@view-transition` on, iOS Safari draws the old page shifted up ~110px (fixed header off the top)
  while it waits for the next page to be ready to fade in** - one frame going to Who We Are, 0.7s going
  to Our Work or Get Involved (the slower pages to be ready). The fade then starts from a correct
  snapshot. Unique to this site because few sites use cross-document view transitions. ⚠ **The recordings were Chrome on iPhone**, not Safari - every iOS browser runs on WebKit, so the fix covers both. Fixed by
  turning the fade off on iOS only: `@supports (-webkit-touch-callout: none) { @view-transition {
  navigation: none } }` in `Layout.astro`. `-webkit-touch-callout` is iOS WebKit only - checked false
  in Chromium and in desktop WebKit, so laptops and Android keep the fade.
- ⚠ **Still not all of it (third recording, Chrome on iPhone, after publishing):** with the fade
  off, Chrome still showed the old page shifted ~110px for ~0.4s before cutting to the new one.
  Safari too, less. bbc.com doesn't do it in the same Chrome. The fade's old-page snapshot (second
  recording) was unshifted, so the page never actually scrolled - the browser *drew* it shifted.
  **Tried and reverted the same day:** a sticky, in-flow header on phones instead of `fixed`. No
  change - and the fourth recording showed why: the fixed **staging pill** moved up by the same
  ~110px, so the browser draws the *whole viewport* offset (about the status bar plus Chrome's
  address bar) while it waits for the next page, independent of the header. It is the gap between
  leaving one page and painting the next, which a site with client-side navigation never has.
- **The fix that addressed the cause: Astro's `ClientRouter` (17 October, on staging first).** See
  "ClientRouter" below.
- **To debug anything iPhone-only again, ask for a screen recording** (Control Center -> Record) and
  step through it frame by frame. There is no Xcode on this Mac, so no iOS Simulator.

## ClientRouter: pages swap in place (17 October 2026)
Built to end the iPhone page-change jump (section above): with a real page load the browser shows the
old page - drawn shifted - until the next one paints, and **from Cape Town every page is a round trip
to Netlify's edge in São Paulo** (netlify.app resolves there; ~0.2s warm per page, vs gov.uk's ~0.01s
from a South African edge). `<ClientRouter />` in `Layout.astro` fetches the next page while the
current one stays put, then swaps it in with a same-document view transition. This reverses the
August decision ("Deliberately not Astro's ClientRouter") - the reasons it gave are handled below.
- ⚠ **A bundled `<script>` runs once per visit, not once per page** (the router dedupes scripts by src
  or text, `swap-functions.js`). Any script that finds elements on the page must go through
  **`onEveryPage(setup)` in `src/lib/page-load.ts`**: it runs on `astro:page-load` (first load and
  every swap), or directly on pages without the router, and hands `setup` an AbortSignal that fires
  before the next swap - pass it to every `window`/`document` listener. Converted: the nav script in
  `Layout.astro`, `PhotoHero.astro` (parallax, header fade), `FlipCard.astro`, Donate's thank-you
  line, Get Involved's open-on-hash, the product carousel. `StoryVideo.astro` needed nothing (one
  delegated `document` listener, added once).
- ⚠ **Inline scripts likewise run only the first time their text is seen.** Our Work's CAST script has
  `data-astro-rerun`; any new inline script that sets up a page needs it too.
- **`<Layout fullReload>` opts a page out**: such pages have no router, so they are always reached
  and left by a full load. Used on **Contact and Save our Hub** (Netlify injects reCAPTCHA's script
  at deploy; it renders the "I'm not a robot" box only on a real load, so a swapped-in second visit
  would have no box and the form would be rejected) and on the **status page** (password, its own
  inline scripts).
- **The cart persists across swaps** (`transition:persist="cart"` on `.cart-slot`), so its count
  doesn't flash; `cart.svelte.ts` closes the drawer on `astro:before-preparation`. The checkout form
  has `data-astro-reload`. Forms posting elsewhere (Mailchimp, PayFast) are ignored by the router.
- Prefetch stays off (`prefetch: false` also disables the router's own prefetch). Cloudflare Web
  Analytics counts router navigations by itself (its `spa` option defaults on).
- Checked in Chromium and WebKit at iPhone size and 1280: same document across swaps, menu, parallax,
  header fade, flip cards, the CAST animation on a second visit, `#goods` from another page, the
  carousel, Add to cart and the cart closing on "Browse the shop", Back, Contact as a full load, and
  the hero photo fading in on swapped pages. No script errors.

## The main pages are kept in memory (18 October 2026)
`src/lib/warm-pages.ts`: once a page has settled, the HTML of every link marked **`data-preload-page`**
(the menu, the header's Donate and Shop) is fetched one at a time and kept in memory for five
minutes; when the ClientRouter is about to load one, its `loader` is swapped for one built from that
copy (`astro:before-preparation`). Measured with every page request delayed 0.4s: 60-110ms to the
new page in Chromium and WebKit, against 400ms+, and no request at all at tap time.
- **Why not Astro's prefetch** (still `prefetch: false`): our HTML is `max-age=0, must-revalidate`,
  so a copy in the HTTP cache still costs a round trip to São Paulo before use; and in Safari Astro's
  prefetch is a plain fetch into the HTTP cache - what blanked pages in September. These fetches are
  `cache: "no-store"`, so nothing reaches the browser's cache. Skipped on Save-Data / 2g.
- **Then each page's banner photo** (`preloadHero`), one at a time at low priority, after all the HTML:
  a `new Image()` with the page's own `sizes`/`srcset`, so the browser picks the very file that
  page will request. ~40-130KB each on a phone (1280w webp), ~350KB for the five, once per visitor
  (photos are cached for good). Banner only, not photos further down. Verified: the swapped-in page's
  photo is the preloaded file, complete, `no-fade`, and no image request at tap time. Unlike HTML,
  photos go through the HTTP cache - that is fine; the Safari bug was about HTML for full loads.
- The custom loader mirrors Astro's: follows the /about -> /about/ redirect (`event.to`), drops
  `<noscript>`, falls back to a full load for a page without the router, and preloads any stylesheet
  the current page lacks (Our Work has its own).
- **Pages that always load in full - `FULL_RELOAD_PATHS` in `src/lib/page-load.ts`, keep it in step
  with the `fullReload` props - are never fetched by script.** Without the guard the router fetched
  Contact, found no router and then did a full load of the same address: the September pattern. The
  menu's Contact link carries `data-astro-reload`; a capture-phase click listener in `Layout.astro`
  adds it to any other link to those pages before the router sees the click.
- **A photo the browser already has is shown at once** (`no-fade`, PhotoHero.astro: an inline check
  straight after the `<img>` on full loads, `astro:after-swap` on swaps, before the cross-fade takes
  its picture of the new page). Reported as the banner "fading in twice": the swap's cross-fade, then
  the photo's own fade half a second later. A photo seen for the first time still fades in.
- "Transition was skipped" in Chromium's console is a navigation started while the previous swap was
  still animating (quick test clicks); harmless.

## Tap feedback: pressed look and loading bar (18 October 2026)
Reported: "sometimes when I click a link I can't tell whether the browser is navigating", worse on a
phone. With the ClientRouter the old page stays put while the next loads and the browser shows no
loading indicator of its own; warmed pages swap at once, anything else is ~0.2s+ from Cape Town with
nothing on screen. **`src/lib/nav-feedback.ts`**, started once per visit from `Layout.astro`'s script:
- **Pressed look**: the link/button under the pointer gets `data-pressed` (opacity 0.6, `!important`
  in `Layout.astro`) and keeps it ~160ms after release. On touch it waits 90ms first and drops it on
  `pointercancel`, so a finger landing on a link to scroll doesn't flash it. Deliberately not
  `:active` (iOS applies it only with a touchstart listener, then flashes it while scrolling).
- **Loading bar** (`.nav-progress`, 3px teal, on `<html>` so swaps don't remove it): starts 150ms
  after `astro:before-preparation` (so instant swaps show nothing), creeps to 85%, completes on
  `astro:after-swap`. Links the router leaves to the browser (Contact, external, every link on a
  `fullReload` page) start it from the click; `pageshow` with `persisted` clears it. Under reduced
  motion it appears full width without the creep.

## Every hero gets a blurred preview of its photo (17 October 2026)
Made while chasing the report above, before the recording showed the real cause. **It was not a layout shift**: every
`PhotoHero` box is sized by CSS (the photo is absolutely positioned in `.hero-bg`), and measured CLS
on the live site at 390px, 4x CPU / 1.6Mbps, cold and warm, was 0 on all nine main pages. What showed
was the photo painting late over the ink background - a dark box, then a cut to the photo.
- **`src/lib/lqip.ts`** makes a 24px JPEG data URI (~550 bytes) from the image's source file at
  build time, via Astro's non-enumerable `image.fsPath` and `sharp`. `PhotoHero` uses it as the
  `.blur-up` background (with `background-position` = the photo's `position`) unless an `lqip` prop
  is given. If `fsPath` ever disappears it returns undefined and the hero falls back to ink.
- The homepage's hand-made `heroLqip` string was removed - the component makes the same thing.
- **The sharp photo fades in over the preview** (0.5s, the user's ask the same day): a
  `.photo-hero .hero-bg.blur-up img` rule overrides the eager-image "no fade" rule for heroes only.
  Cost: LCP is recorded when the fade starts, a few hundred ms later. Off under reduced motion.
  ⚠ A `<noscript>` style shows the photo without JavaScript, and it needs `!important` - Astro places
  its stylesheet links after it in `<head>`, so at equal specificity the stylesheet won (measured:
  opacity stayed 0 with JS off). Checked in Chromium and WebKit: 0 while loading, 1 after, 1 warm.
- Not done: `zoom` heroes (Corporate partnership, desktop) show the preview unzoomed, so the blur
  sits slightly differently from the photo - invisible in practice. Contrast unaffected: the
  preview is the same photo, blurred, under the same tint.

## The contact form has Netlify's reCAPTCHA (14 October 2026)
A porn-link spam message reached info@ through the contact form overnight on 13 October: Netlify's
content filter (Akismet) had caught 27 others, the honeypot catches only the crudest bots, and
neither stops a bot posting straight to the form. Kerry: "We need some serious security".
- **Netlify-provided reCAPTCHA v2** (option A of two; the other needed the charity's own Google
  reCAPTCHA keys in `SITE_RECAPTCHA_KEY` / `SITE_RECAPTCHA_SECRET`): `data-netlify-recaptcha="true"`
  on the `contact` form and on the hidden `shop-enquiry` declaration, plus the placeholder
  `<div data-netlify-recaptcha="true">` before Send. Netlify injects the "I'm not a robot" box at
  deploy and **rejects any submission without a valid tick, server-side**. Checked against Netlify's
  spam-filters docs on the day.
- ⚠ **It only works with an ordinary form post**, so the background `fetch` submit, the "Message
  sent" toast and the error line were removed: the form posts to `/contact/thanks/`
  (`src/pages/contact/thanks.astro`, noindex, out of the sitemap). **Nothing shows locally** - the
  box only exists on a deployed site.
- **`shop-order` can't carry it** (our own function fills it in), so in principle a fake "order" can
  be posted to sales@. That is why step 1 for orders is to confirm the payment in PayFast first.
- **`save-our-hub` has it too** (same day): the page is hidden, but Netlify accepts posts to its form.
  An ordinary post back to `/save-our-hub/?sent=1#hub-form`, which shows the existing thank-you line.
  So every form a person can reach is covered; `shop-order` is the only one without (see above).

## Orders go to sales@, and the newsletter asks for a name (13 October 2026, Shan)
- **"Any orders should go through sales@"** (Shan; Kerry had said web orders go to info@ - Shan's
  answer is the later one). Netlify routes notifications **per form**, so shop enquiries now have
  their own form: the contact page submits as **`shop-enquiry`** (declared hidden at the foot of
  `contact.astro`) when opened with `?topic=order`, `custom-dolls` or `wholesale-dolls`, and as
  `contact` otherwise; `form.reset()` restores `contact`. The paid-order form is `shop-order`. **Both
  need a sales@ notification in Netlify** (Forms → Form notifications). This also settles `q43`.
- **Newsletter: First name and Surname, both required**, posted as `MERGE1` / `MERGE2` - the field
  names Mailchimp's own hosted form uses for the audience's First Name / Last Name, so they fill the
  existing columns. **The sign-up has its own footer row under the socials** (the divider beside
  them is gone); from 900px label, names, email and Subscribe sit on one line, narrower the names
  share a row above the email. Checked at 1440, 1280, 900, 820 and 390. Fields and Subscribe are 36px
  tall (were 44px; the user's call), still well over the 24px touch-target floor. From 900px the form
  fills the row: the three fields are equal width (244px each at 1280) and Subscribe ends at the
  container's right edge. Field borders are grey, 40% white (~3.7:1 on the ink footer, above the 3:1
  floor for a field's edge); the button keeps its teal outline. Spam protection was already Mailchimp's off-screen bot trap; **double opt-in** (a
  confirmation email) is Mailchimp's own setting, Shan's to switch on.

## Bot sign-ups to Mailchimp's "Volunteers" list (18 October 2026)
Kerry forwarded "New subscriber to Volunteers" notifications: made-up names, dotted Gmail addresses
(list bombing), **Subscriber IP 127.0.0.1**. Our footer form (titled "Souper Troopers", audience id
`da88c4e011`) posts from the visitor's browser, so Mailchimp would record a real IP - so probably not
ours. **The old WordPress site is still live on Webtimes' server** (`154.66.197.17`; reach it with
`curl --resolve soupertroopers.org:443:154.66.197.17`): its Contact Us page has an Elementor form
(First Name, Surname, Email, Phone, Message), and Elementor can pass entries to Mailchimp from the
server - matching both the names and the 127.0.0.1. A strong lead, not proven.
- Advised: Webtimes to switch the old website off (keep email with them); double opt-in on the
  audience (the fix that matters - Audience → More options → Audience settings, checked against
  Mailchimp's help on the day); delete the fake contacts; "View Subscriber" shows the source.
- **reCAPTCHA on our footer form: held off, the user's call.** Revisit only if fake sign-ups continue
  once the old site is off and double opt-in is on.

## Bracelets taken off the site (12 October 2026, Kerry)
`productCategory-bracelets` unpublished in Sanity (draft kept - republish to bring them back). The
shop landing page now shows three tiles across from 901px (`category-grid--three`), and an odd last
tile is centred in the two-column layout. Mentions removed from the shop intro, the Google listing
description (page and `docs/google-business-profile.md`) and the editing guide.

## Launch (prepared 2 October 2026, for Monday 5 October)
- **The runbook is `docs/launch-day.md`**: the Netlify domain setup, exactly what HostFaddy changes
  (apex and `www` only, "DNS only", every email record untouched), the checks after, and the rollback.
- **The `launch` branch** (pushed to GitHub; Netlify doesn't build branches) holds the changes that
  must not reach `main` before the DNS switch: `PRE_LAUNCH_NOINDEX = false` (which also drops the
  Internal header link), `site: 'https://soupertroopers.org'`, robots.txt switched over (Disallow gone,
  crawler rules on, real sitemap), the `llms.txt` pre-launch line removed, per-page `noindex` on
  `/request-for-comment` and the two order pages (the blanket used to cover them), and the real
  address in the comments allowlist, the Studio's `TRIGGER_URL` and the PayFast fallback. Verified on
  a build: 9 pages carry noindex, every public page doesn't, 25 sitemap URLs all on soupertroopers.org.
  ⚠ **It branches from `dev` at `198599f`** - anything committed to `dev` before Monday must be merged
  into `launch` (`git checkout launch && git merge dev`) or it will be missing at launch.
- **Main address: `soupertroopers.org`, `www` redirecting to it** - chosen by default; the user can
  still swap it (one line in `astro.config.mjs` plus Netlify's primary domain).
- **Redirects from the old WordPress site are on `dev`**, going out with the next normal publish (`public/_redirects`, 59 rules
  built from its sitemaps: ~18 pages, the old shop, 27 news posts to Our Work's stories, attachment
  pages, categories). Non-forced, so they never shadow a real page. Tested on Netlify's own server.
- **The shop launches without online payment.** Netlify's PayFast settings are still the test
  account's (merchant `10052763`, checked 2 October by asking the checkout function what it would send
  - it has no side effects; the real account is `13206553`, as on the Donate page). The user set
  `PAYFAST_MODE` to `live`, which only takes effect at the next deploy and with test details would
  send shoppers to PayFast's error page - advised setting it back to `sandbox` until the live merchant
  ID, key and passphrase are in Netlify. `SHOP_CHECKOUT` in `src/lib/shop.ts` is **true on `dev`, false on
  `launch`**: off, the basket icon leaves the header and Add to cart becomes "Order this", opening the
  contact form with "I'd like to order: <item>" started (topic "Shop order"; the item comes from the
  URL, trimmed to 120 characters). To turn checkout on: live details in Netlify, `PAYFAST_MODE=live`,
  the switch to true, publish, one small real purchase.
- **Not done**: the Cloudflare Web Analytics token for the real domain - deferred until after launch.

## Mobile page-to-page shifting (fixed 30 September)
Reported on a phone: the page re-laid-out on every navigation. **It was the header, not the page
banners** (except the homepage's). Astro's island bootstrap is an inline script that pauses parsing,
so the browser painted the header before the cart island and the menu button existed, then moved
Donate / Shop sideways when they arrived (`.header-actions` x209 -> x118 at 390).
- **`.cart-slot`** wraps `<CartWidget>` with a 35×35 minimum, so its space is reserved before it
  hydrates. **Below 761px the menu button is absolute** and `.header-actions` keeps a right margin
  for it, so nothing waits on it.
- **The homepage hero has per-width `min-height` floors** equal to its measured natural height
  (390 / 455 ≤413 / 495 ≤359 / 575 ≥761 / 590 ≥901 / 545 ≥1046), because it grew 149 -> 462px as its
  text parsed. Checked equal to natural at 27 widths; change the hero copy and re-measure.
- Throttled CLS 0 on `/`, `/donate/`, `/get-involved/`, `/save-our-hub/`. At 320px the Donate / Shop /
  cart group sits on a second row under the logo (before, the menu button wrapped instead).
- Same day: Get Involved's individuals card wedge is 164px tall at ≤520px and 761-1025px, where its
  route links wrap to two lines and fell out of the blue; Save our Hub's card labels right-align
  (`.hub-cta` stretches).

### The Worry Dolls, by variation (2026-09-24)
The 21 September review's shop asks, built on Shan's studio shots (`Content/Shop/Dolls/<variation>`).
- **`shopItem.gallery`** (array of images, "More photos") joined `photo` ("Main photo"). The product
  page renders `[photo, ...gallery]` as a scroll-snap carousel: it swipes and scrolls with no JS; an
  inline script only adds ←/→ buttons (44px), a live "n / N" counter and arrow keys, and the controls
  stay `hidden` without it. Slides are fixed 3:4 with `object-fit: contain` on white, so nothing jumps
  between photos. All slides go into the `Product` JSON-LD `image`.
- **Product pages, 25 September**: the carousel's shape comes from the **lead photo's own
  dimensions** (`photoDims`, from Sanity's image metadata, set as `--slide-ratio`), not a fixed 3:4,
  with `object-fit: cover` - dolls stay 3:4, the square gift tags fill their box, every slide of a
  product shares the lead's shape. The details column is **the site's white card**, top-aligned with
  the photo: price as the heading line (1.9rem / 800), then `details` or else the **first sentence of
  the category's description** (`categoryDescription`, now in `getAllShopItems`), left out entirely
  when neither exists; the handmade note as plain muted text in the category page's wording ("The
  photos show each style"); Add to cart or the sold-out line; the collection note under a hairline.
  The meta description and `Product` data still use `details || description` - unchanged. Inner hero
  `h1`s have `text-wrap: balance` (page and band only - the homepage headline is Kerry's copy, `q37`),
  so "(pack of 3)" no longer splits.
- **One white box since 26 September (the user's call)**: `.product` is the box (white, radius,
  hairline + shadow, `overflow: hidden`); the photo column runs to its top, left and bottom edges
  with no radius of its own, so a white-backed doll photo reads as part of the box. The gift tags'
  photos are on their grey sweep, so on those pages the photo shows as a grey panel inside it.
  - ~~The details are spread down the box's height with `justify-content: space-between`~~
    (**changed the same day**: it left two ~200px voids that stranded Add to cart). Now
    `.detail-top` (price, copy) and `.detail-buy` (handmade note, Add to cart / sold out) **stack from
    the top** with a `--space-6` gap, and only `.product-note` is pushed to the base
    (`margin-top: auto`). The white under the button on a laptop is the photo's height, not a gap to
    fill - don't reach for `space-between` again. Stacked on a phone they follow one another.
  - **The carousel controls sit over the photo's foot** (absolute, centred, in a near-white pill so
    the counter reads on the gift tags' grey too). Beneath the photo they added ~60px to the left
    column (doll box at 1280: 802 -> 730px). `.carousel-controls[hidden] { display: none }` is
    load-bearing: the component's own `display: flex` beat the UA's `[hidden]`, so dead buttons
    showed whenever the script hadn't run. Verified: arrows step 1 / 8 -> 2 / 8 and back.
- **Cards and share images pad instead of crop** (`fit("fill").bg("ffffff")`). The doll shots are 3:4
  portrait, and the old square crop clipped hats and feathers. The only other items (two gift tags)
  are already square, so the change is a no-op for them.
- **Data, written by a one-off `sanity exec --with-user-token` script** (not kept): 43 distinct images
  (45 files; Sanity de-duplicates the two files Shan put in two folders). Each of the nine products got
  a lead photo, the rest as gallery, a Shan-list name ("African Worry Doll - Christmas Elf", singular
  "Doll" throughout) and an **explicit slug** (`african-worry-doll-<variation>`), so renames no longer
  move URLs. **Madiba became General** (same document, `UohOeKbgohNmjusgcltWlT`, kept R250) — Shan: a
  one-off custom doll, and General is on her list.
- **On the category page, for `worry-dolls` only**: the handmade note above the grid, a dashed
  **Custom dolls** card after the products ("batches of 10 or more, priced on request"), and a
  **wholesale by appointment** line — both `mailto:manager@` with a subject. The note repeats on each
  doll's product page. ~~⚠ The price, minimum, inbox and the two double-filed photos are unconfirmed:
  `q33` on the status page.~~ **Confirmed by Shan on 2026-09-25 (`q33`)**: General is R225 (was R250,
  changed in Sanity), custom orders from 10, custom and wholesale enquiries go to
  **sales@soupertroopers.org** (the shop's "Ask about an order" card still goes to manager@), and the
  two double-filed photos belong to General (`6.png`) and Magnet (`8.png`) - both removed from
  Female's gallery.
- **Same day, tidy-ups**: General moved to third (after Female, Male), and the Worry Dolls **category
  photo** (the `/shop` landing tile) is now a composed 1600×1200 of three new shots side by side
  (Female 24, Brooch 37, Literary 35) - one portrait doll in a landscape tile would lose its head to
  the crop. Built as an HTML page screenshotted by Playwright, each photo in its own third with a
  radial mask softening its edges into white (the photos' slightly grey interiors otherwise show as
  faint boxes). **Still not done**: per-doll "details" copy is empty.
- **The Gift Tags category tile, same day**: a 1600×1200 composite of the two pack cards side by side
  (India Harris `DSC_7519` left, Hans Moolman `DSC_7525` right, from `Content/Shop/Dolls/Tags/`),
  built with the repo's `sharp` (script in the session scratchpad, not kept): each card located by
  its printed ink, a 1200×1600 crop around it scaled to a 900px half, the two halves overlapped by
  200px with a linear feather, and the studio grey lifted ×1.05 so it sits near the other tiles'
  white. Judged at the tile's real size (337px), not at full size - at full size a card filling 60%
  of the frame looks generous, at tile size beside the coffee and dolls it looked lost. Two earlier
  attempts are orphaned assets in Sanity (`e9176…`, `6e1ab…`), unreferenced and harmless.
- ⚠ **A build straight after a Sanity write can read stale data for about a minute.** The site's
  client uses the CDN in production (`useCdn: !import.meta.env.DEV`), and the CDN caches per query
  and API version - a query checked with a *different* `apiVersion` can already be fresh while the
  site's (`2026-08-08`) is not. Found when a rebuild still showed the old doll order. Before
  publishing right after a content edit, confirm the built HTML, or wait a minute.

### The shop grid, decluttered (2026-09-24)
Adrian on the 21 September review: the product grid read as cluttered, and he preferred the old
site's larger images without card borders; Hilton: "simple is sexy". Applied to the category pages,
the product pages' "More from" row (both via `ItemCard.svelte`) and the `/shop` landing tiles.
- **No card boxes.** The white product photo is the only shape; name, price and button sit on the
  page beneath it. Landing tiles likewise: a rounded 4:3 photo, then name, blurb and "Shop →".
- **`.product-grid`** (global, in `Layout.astro`): fixed **3 columns, 2 below 900px** - never 1, since
  products are browsed by picture. Fixed counts replace `grid-3`'s auto-fit, which was fitting four
  small cards at 1280 (photos ~200px, now 332px), and they also do `.grid-fill`'s job: a short row
  never stretches. Row gap larger than column gap, since nothing else separates one product from
  the next. The landing tiles stay on `grid-3` (one column on a phone - they carry a blurb).
- **`shortProductName()`** (`src/lib/sanity.ts`) shows "Female" under an "African Worry Dolls" page,
  "India Harris (pack of 5)" under "Gift Tags - Worry Dolls". It strips only when the part before
  " - " is the range's own name, singular or plural, ignoring anything after the range's own dash;
  otherwise the name shows whole. Passed as `shortName`; the full name stays on the alt text, the
  cart and the product page.
- ~~**Add to cart is a small `.btn-outline` (ink)**~~ **Removed from the grid on 2026-09-25.** Each
  tile in `ItemCard.svelte` is now **one link** to the product page - photo, name and price - and
  Add to cart lives on the product page only. The sold-out label stays. Still no card box.
  - The photo's alt is empty and the name is the link's text; where the tile shows a short name
    ("Female"), the full name is a visually-hidden span and the short one `aria-hidden`, so the link
    reads "African Worry Doll - Female, R225". The name stays underlined at rest (the link cue);
    hover turns it teal-dark and scales the photo; focus is a 3px teal ring 4px outside the tile.
  - `id` and `categoryName` are still accepted but unused - the callers pass them and it saved
    touching both pages.
- **Product pages lost "More from <category>"** (2026-09-25): the category page is one click back and
  already shows every sibling. The breadcrumbs and the "← All <category>" link stay; the back link
  now sits in its own short section. The `related` prop went with it. URLs and `Product` /
  `BreadcrumbList` data are unchanged.
  - **The "← All <category>" link went too, on 2026-09-26** (the user's call): the hero's breadcrumbs
    already link to the category, and once the product became one white box, a lone link between it
    and the footer read as a leftover. The box now sits directly above the footer (64px at 1280,
    48px at 390). Its `.back-to-category` styles were deleted with it; don't bring it back as a
    phone convenience - the back gesture and the breadcrumb serve that.
- Verified 2026-09-25 at 390 and 1280 on Worry Dolls, Gift Tags and a product page: no sideways
  scroll, no buttons left in the grid, tiles reachable by Tab with the ring showing, and Add to cart
  on the product page opens the drawer with the item in it.
- **Landing tile "Shop →" is ink and underlined**, not teal-dark: off a white card, teal-dark on
  `--st-bg` is 4.28:1, under AA at that size.
- **Custom dolls and Wholesale are one dashed box under the Worry Dolls grid**, two columns (stacked
  below 700px). As a card in the grid, Custom sat alone on the last row once the boxes went. The one
  new piece of copy is the "Wholesale" heading.
- Checked at 390 and 1280 on the Worry Dolls, Gift Tags, a product page and `/shop`: no sideways
  scroll, buttons 35px tall, Add to cart still adds.

### The shop grid gets its cards back (2026-09-25) - to show Adrian on the 30th
⚠ **This reverses "The shop grid, decluttered" above** (Adrian's cardless grid, 21 September), at the
user's call, in step with the site-wide `.card-cta` motif. Show it to Adrian on the 30th rather than
treating it as settled.
- **`ItemCard.svelte` is the site's white card with the wedge**: photo edge to edge (the shop tiles'
  `#f3f2ef` stage wash, multiplied, so white-backed shots don't melt into the card), the price as a
  white pill over the photo's top-left (ink, 700, soft shadow; "Sold out" in muted ink on `#eeedea`
  replaces it), the name in ink with no underline, "View" over the wedge. The whole card is one link;
  still no Add to cart in the grid. Worry Dolls and Gift Tags; the coffee page is untouched.
  `.item-card` is excluded from `.card-cta`'s phone padding rule, since its padding is on the body.
- **Items-mode category intro**: the description in a `.section-intro` at 46rem, first paragraph a
  1.2rem ink lead, the rest muted. Coffee (attributes mode) keeps plain prose.
- **Only the description's first paragraph shows; the rest is behind a `.card-more`** (25 September,
  the user: the Worry Dolls intro read long-winded; option 1 of four discussed). No words changed.
  Discussed for later: leading with Shan's "whispered to and tucked under a pillow" line, and
  rewriting the Souper Squad paragraph once `q38` says whether the Squad still exists - both change
  her copy, so they go to her first.
- **Worry Dolls' handmade note is a centred `.section-intro.statement`** above the grid: "Every doll is
  handmade, so yours will be one of a kind." as the h2, "The photos show each style, not the exact doll
  you'll receive." beneath. Same words, no callout rule. (The product pages keep their own note.)
- **Custom dolls and Wholesale are two white `.card-cta` mailto cards** under a new h2 "Custom orders
  and wholesale" ("Ask about a custom order", "Email us for prices"; subjects unchanged). The
  wholesale line lost its inline link: "Buying for a shop or a corporate gift? Wholesale is by
  appointment and we'll send prices." The left-rule callout styles went with it.
- Checked at 390 and 1280 on Worry Dolls, Gift Tags and a product page: no sideways scroll, every
  card one link with no nested controls, labels 16px off the card's foot, teal focus ring.
- **Later the same day, reworked with the user** (no white behind the name; room above the image;
  the wedge looked "half above, half beneath"; title above the price). Final shape in
  `ItemCard.svelte`: **the price pill, then the photo, then the product's name and arrow on the
  wedge in place of "View"** (the user's idea, same day: the label says where the link goes, like
  "Visit the shop →" elsewhere). On cards under 300px wide (phones) the name drops to 0.95rem with
  12px side margins and balanced wrapping, so the longest ("Hans Moolman (pack of 3)") takes two
  lines, not three. The wedge now overlaps the photo's foot and is opaque and a shade darker (`#d5e7e8`, hover `#c6e1e3`) - at
  20% the dolls' feet showed through it. The photo sits at z-index -2 so the wedge (-1) is above it.
  - **The card takes the photo's own backdrop colour**, read at build time by `src/lib/backdrop.ts`
    (per-channel median of the top 12 rows of the *unpadded* photo: dolls `#fefefe`, gift tags
    `#e8e8e8`), used as the card's own colour. The same colour is the `bg` of the
    Sanity `fit("fill")` padding, so there are no faint edges where the padding meets the photo.
    Sanity's palette was tried and is useless here (it describes the product's colours); sharp's
    `dominant` is too coarse; a top-edge fade washed out the dolls' heads.
  - An intermediate version put the name over the photo's foot with a white fade under it for
    contrast (Christmas Angel's name crossed its wings at ~3.2:1). Dropped once the name moved to the
    top, which needs no fade and no contrast check on photo pixels.
- **The card look was chosen over the plain look** (the user, 25 September: the cards "look
  cuter"), after a temporary `?look=` switch compared them; the switch and the plain CSS are gone.
- **Cards are the photo's backdrop colour itself** - `#fefefe` for the dolls, `#efeeec` for the gift
  tags - with no stage wash. The wash (`#f3f2ef`, multiplied) was there to give white-backed photos an
  edge on white cards; once the card became the backdrop it only made them off-white, too close to
  the page ground. Known and small: the India Harris photo's sweep lightens towards its top-left,
  so a faint edge shows where that photo begins; fixing it means re-cropping the photo.
- ⚠ **`@sanity/image-url` crops by itself when given both a width and a height, even with
  `fit("fill")`**: with no crop set in the Studio it still adds `rect=` for a centre square, so every
  3:4 doll lost ~12% top and bottom before padding (the user noticed the originals weren't cropped).
  `.ignoreImageParams()` removes it - on the three `fit("fill")` URLs (card photo, backdrop read,
  product share image). The trade: a crop set in the Studio is ignored there too, which for padded
  product photos is what we want.

### Shan's replies of 27 September
- **`q38` settled: the Souper Squad continues** - it is the team that makes and packs the products;
  what ended was the funded programme that started CAST (the Our Work card stays removed). Every other
  Squad mention stays. Who We Are's line is now Shan's wording: "More than twenty people in our Souper
  Squad earn a stipend through Souper Troopers social enterprise." No names - the Squad changes.
- **`q40`: R40 per bracelet** (the shop was already right), beaded, adult and kids' sizes. The
  bracelets category now has the description "Beaded bracelets, in adult and kids' sizes." Still open
  (`followUp`, still flagged for launch): is the kids' size R40, and should buyers choose a size? If
  yes, the attributes become word x size (10 variants), or a size note in the order.
- **`q17`: "using the word homeless or beneficiaries"** - ambiguous; asked whether that means the
  pages themselves too. Pages keep "people experiencing homelessness" until she answers.

### Replies of 29 September
- **`q40` closed**: kids' bracelets are also R40 and buyers choose the size. `attributeVariants` is now
  ten options, "Souper, adult" ... "Respect, kids" (one dropdown, no code change).
- **`q29`: the board meets Thursday 1 October**, not 28 September as the minutes had it. Header lockup
  stays until then.
- **`q34`**: Kerry (WhatsApp) has asked Webtimes for the DNS settings; her login is the WordPress
  backend only. She asked whether the new site means cancelling Webtimes' R400/month (hosting and
  basic maintenance). Answered on the page (hosting is on Netlify, currently a small subscription the user pays, likely free once changes settle): **not before launch** - Webtimes likely holds the domain
  registration and possibly email; keep them until ~a month after launch, then ask what the R400 covers
  and downsize or move domain/email as a separate step.
- **Where soupertroopers.org actually lives (checked 29 September, public DNS + whois):** registrar
  **Diamatrix (domains.co.za)**; nameservers **Cloudflare** (`alexa`/`robert.ns.cloudflare.com`, changed
  12 August 2026), and that Cloudflare account is **looked after by HostFaddy** (Kerry, via Webtimes, same
  day). The website is on Webtimes' server (`154.66.197.17` = `server.wtdns.co.za`); mail goes through
  **SpamExperts** (MX `mx.spamexperts.com` etc., SPF `include:spf.antispamcloud.com`), i.e. almost
  certainly Webtimes-hosted email. There is also a `google-site-verification` TXT record - someone
  already has Google Search Console for the domain. Kerry forwarded a Webtimes panel screenshot showing
  `ns1/ns2.wtdns.co.za` (not the live nameservers) **and a login - never use it**; the user asked her
  directly and she may need reminding to have that password changed.
  - **Launch step**: HostFaddy changes the apex and `www` records to Netlify's values, touching nothing
    else (MX, SPF, the verification TXT). Add the domain in Netlify first to get the exact values.
- Kerry's "Q14 & 36" were the page's visible numbers for `q34` and `q29`.
- Shan asked (WhatsApp) for **one more login to the status page** - a `STATUS_USERS` entry, which the
  user sets in Netlify, followed by a production redeploy (see the auth section).

### Custom and wholesale dolls go to the contact form (28 September)
From a second pass over the 21 September transcript: Adrian asked for these enquiries to reach a form
"rather than you missing an email". The two cards under the Worry Dolls grid now link to
`/contact/?topic=custom-dolls#send-message` / `?topic=wholesale-dolls`; a script in `contact.astro`
starts the message and fills a hidden `topic` field (in the static HTML, since Netlify drops fields it
didn't see at deploy). Unknown topics are ignored. Labels: "Ask about a custom order", "Ask for
prices".
- ⚠ **Submissions now go wherever the `contact` form's notification points**, not to sales@ (which
  Shan named for these on 25 September). `q43` asks the client which; if sales@, add it as a second
  notification in Netlify (Site configuration → Forms → Form notifications).
- Same pass added `q41` (seasonal dolls: Kerry wanted Madiba kept and hidden out of season; Shan
  called it a one-off, so it became General) and `q42` (photos of the dolls in use or being made).
  At the user's direction (they can't answer these for the client), the rest went on the page too:
  `q43` (custom/wholesale enquiries to sales@ or the general inbox), `q44` (seasonal shop banner),
  `q45` (quiet launch first), `q46` (a building page). Adrian's "will video slow the site down?" is
  ours to answer, on the call: story videos load only on play; a hero loop would be ~2-3MB with a
  poster still.

### Bracelets: a fourth shop category (2026-09-25)
Shan's bracelet photos (`Content/Shop/Bracelets/DSC_7515-7517`) were raised on `q2` in August; on 25
August she confirmed they're a real product at R40. Added at the user's call:
- **They're five bracelets, one word each** - Souper, Trooper, Dignity, Love, Respect - not one
  bracelet reading the phrase, which is how `q2` described it. So `productCategory-bracelets` is an
  **`attributes`** category like Coffee: five options at R40 each, one page, Add to cart. `q40` asks
  whether R40 is per bracelet or for the set, and for material, maker and sizes; if it's the set,
  it becomes one option at R40.
- Blurb (approved word for word): "Beaded bracelets spelling out Souper, Trooper, Dignity, Love and
  Respect." No description until Shan sends details. `order: 4`.
- **Coffee and Bracelets use the product pages' one white box since 2026-09-26** (the user: the card
  should fill the width and the photo can be bigger). `AttributeProduct.svelte` was a 700px `.card`
  with a 320px square photo; it is now the same full-width box as `shop/[category]/[item].astro`'s
  `.product` (keep the two in step): the photo flush on the left, the price as the heading line
  (1.9rem / 800), "Choose an option", Add to cart, and the product page's collection note pushed to
  the base. Photo 530×398 at 1280 (was 320×320), full width stacked on a phone.
  - The page now asks Sanity for the category photo **uncropped** (`width(1100)`, no height or
    `fit("crop")`); the box is 4:3 and covers. The two photos are 16:9 (2134×1200) with the product
    centred, so the trim is backdrop only - checked at 1280, 900, 390 and 360.
  - The old `border: none` on its button was removed (the `.btn` border rule), and the photo is
    `eager` + `fetchpriority="high"`, as on the product pages.
- Photo: a 1500px square crop of `DSC_7515` (all five), tight on the bracelets - the first, looser
  crop left them small in both the tile and the page. The other two shots are wide and unused.
- Written by a `sanity exec` script (not kept); ⚠ it must run from inside `studio/`, since the
  script imports `sanity/cli` and a script in the scratchpad can't resolve it. The dev server
  needed the `[slug].astro` file touched before `/shop/bracelets/` stopped 404ing - its route list
  was built before the category existed.
- **The landing tiles match the product cards** (25 September, the user): each tile is its photo's
  own backdrop colour (`--card-colour`, set in `shop/index.astro`), the stage wash is gone, and the
  wedge is solid `#d5e7e8` (hover `#c6e1e3`). The colour is read by `backdrop.ts` with
  `edge: "bottom"`, from the 4:3 crop the tile actually shows, and **only from the outer 15% of the
  bottom edge each side** - the coffee's beans and the bracelets' stand run to the bottom and
  skewed a whole-row reading (the coffee tile went brown). Result: coffee and dolls `#ffffff`, gift
  tags `#f4f3f1`, bracelets `#e6e5e3`. The tile blurb is ink at 0.75 (was 0.65, 4.49:1 on the
  bracelets' grey; now 6.0:1 or better).
- **Two category photos were rebuilt as 4:3 composites, in the images themselves** (not CSS, so
  they stay swappable in the Studio; the user asked for no gradients in code):
  - **Coffee**: the 600px cut-out on pure white, placed on a 1600x1200 white canvas at 940px tall
    (~78% of the height, centred; 58% and then 66% were tried and read too small beside the dolls). It was a tight square with the
    bags touching the top and the beans the bottom. The original cut-out
    (`image-d17a8812...-600x600-png`) is kept in the media library, unreferenced. The coffee's own
    page takes the centre square of this, so its bags are smaller there than before.
  - ⚠ **Final, later again the same day: natural grey with a white fade baked into the bottom.**
    The whitening below was "directionally right" but too intense - the gift tags' card borders
    disappeared into the white. Both images now keep the photos' own soft grey and fade to pure
    white over their bottom 20-22% (smoothstep, baked into the pixels, so the file stays a plain
    swappable Sanity image and the tile still reads `#ffffff` from its bottom corners).
    - **Gift tags**: 1300x1500 crops of `DSC_7519` / `DSC_7525` from row 1260, scaled 0.68, each with
      a 200px soft alpha edge, on a canvas of the photos' own edge grey (median `#eeedec`), centres at
      30% / 69%; fade from 78% of the height. Cards ~70% of the height, borders visible.
    - **Bracelets**: the stand-faded (not whitened) frame, 1560px-wide 4:3 around the stack, fade from
      80%. The stand shows as a soft cream column that dissolves above and below.
    - Assets: tags `image-fb964aa9...`, bracelets `image-2bb02fd4...`; the whitened pair was deleted.
  - ⚠ **Superseded later the same day: all four tiles are now on pure white** (the user wanted the
    bracelets and gift tags whiter, not off-white, and filling the tile like the coffee and dolls).
    Both were rebuilt from the originals with a **whitening pass**: near-neutral pixels (saturation
    under ~22-24) have their lightness stretched so anything above ~208-222 becomes 255 and darker
    greys ramp up (the soft product shadows survive, which grounds them as the dolls' shadows do);
    saturated pixels - beads, artwork - are untouched.
    - **Gift tags**: `Dolls/Tags/DSC_7519` (India Harris) and `DSC_7525` (Hans Moolman), each whitened,
      cropped 1260px wide from row 1300 with its whole shadow, scaled 0.76 and placed at 30% / 68.5%
      across a 1600x1200 white canvas with a `darken` blend (so the crops can overlap without seams).
      Every canvas edge measures 255. Cards fill ~72% of the height.
    - **Bracelets**: the stand fade below, then whitening (LO 160, HI 208), then a 1560px-wide 4:3
      frame around the stack scaled to 1600x1200. The stack is wide, so it fills ~66% of the *width*,
      ~50% of the height. A faint trace of the stand remains behind the right-hand ends.
    - All four tiles now read `#ffffff`, so `backdrop.ts`'s bottom-corner reading is a no-op here
      until someone uploads a photo on a coloured backdrop - it stays for that case.
  - **Bracelets**: a 1800x1350 crop of `DSC_7515`, with the display stand faded out above and below
    the bracelets. Per row, the backdrop behind the stand is rebuilt by blending between the sweep
    either side (columns 90px in from each edge), and blended over the stand with a smoothstep ramp
    (rows 330-130 above, 1010-1230 below, in the crop's coordinates); the bracelets themselves are
    untouched. Without it the cream stand ran off the photo's foot and left a line against the grey
    card. Script not kept - a sharp raw-pixel pass, easy to redo.
- **Experiment, 26 September (on `dev`, not published): the blue footer raised behind all of the
  tile's words.** The card's own `::after` wedge is off for `.category-tile`; `.category-tile-body::before`
  draws the same solid `#d5e7e8` (hover `#c6e1e3`) behind the whole text body, with a 24px rising top
  edge over the photo's foot. Drawn by the body so it always fits the words, however long a blurb runs.
  Ink on it measures 12.2:1, the 0.75 blurb 6.0:1 (hover 11.3 / 5.7). Revert = restore the two
  `a.card-cta.category-tile::after` background rules and delete the body `::before` block.
- **Tile photos are 3:2 since 26 September (were 4:3).** At 4:3 the cards were near-square (518x528
  at 1280, taller than wide) and the 2x2 read as one heavy block - the user found the proportion
  "a bit off". 3:2 gives 518x485 (1024: 480x459; phone: 350x395, was 350x424) and the grid is ~85px
  shorter. 16:9 was compared and rejected: it clips the tall coffee bag's top and the gift-tag cards'
  bottoms. The Sanity files stay 4:3 composites; the tile's `object-fit: cover` takes the middle
  3:2, so they have ~6% spare top and bottom. The backdrop read in `shop/index.astro` now samples a
  900x600 crop to match what the tile shows (gift tags `#fcfcfc`, bracelets `#f8f7f7` - just short of
  their baked fade's pure-white end, and matching the frame exactly).
- ⚠ **Superseded the same day (26 September): the cards are true squares.** Principle behind it
  (discussed with the user): a *near*-square reads as a mistake; commit to a square or to a clear
  rectangle. The user chose squares, with the footer keeping its height.
  - `.card.category-tile` is `aspect-ratio: 1 / 1`; `.category-tile-body` is `flex: 0 0 auto` (its
    natural height); `.category-tile-img` is `flex: 1 1 0` and takes the rest of the square.
  - **Equal footers**: side by side (701px up) every text body has `min-height: 161px` (182px from 701
    to 900px, where titles wrap), so both photos in a row are the same height and the blue footers'
    top edges line up although the Bracelets blurb runs to two lines. A subgrid version was tried and
    collapsed the photo track to 12px (a grid-level `aspect-ratio` with an `fr` track resolves to the
    minimum) - don't reach for it again.
  - Measured: 518x518 at 1280/1440 (photo 357, text 161), 480x480 at 1024, 378x378 at 820, 319x319 at
    701, 350x350 at 390. No sideways scroll.
  - **The photos are now 2134x1200 (16:9) files in Sanity**, so the frame (wider than 4:3 on laptops,
    ~1.85:1 on phones) crops only backdrop: dolls, gift tags and bracelets are the previous 4:3
    composites with their outer columns copied outward (`sharp.extend({extendWith: 'copy'})`) - seamless
    on a plain or smooth backdrop. The coffee was rebuilt at 810px tall so its bags keep headroom in the
    shortest frames. Assets: coffee `image-dc075d10...` (replaced `image-60b4932d...` when the coffee was made larger), dolls `image-adcec3f6...`, tags
    `image-c72df349...`, bracelets `image-138635a3...`; the 4:3 versions are still in the media library.
  - The Coffee and Bracelets pages take a centre square of the same photo; checked, both still read well.
- **The shop landing page is 2x2 from 701px** (`.category-grid` in `shop/index.astro`), since three
  across stranded the fourth tile; `.grid-2` alone would still fit three at 1280.

### Trial: a light tint on Get Involved's banners (2026-09-24)
⚠ **Switched off 2026-09-25 by design brief phase 2, then dropped for good the same day** (the
brief's tint bullet): the class and its CSS are gone. See "The tint: dark, held to the text side".
Adrian, 21 September: the site sits on a lot of black. The two audience banners now use a pale tint
(the page's own off-white, 0.92 -> 0 left to right) with ink text and a solid white "See how" pill -
all behind a `gi-tint-light` class on the two `.gi-band-media` elements, so **deleting that class
restores the dark version** with no other change. Measured on real pixels with the text's own colour:
headings >=4.5:1 (large text needs 3), paragraphs >=5.7:1, at 360-1440px. It is a trial to show on the
30 September call; if it's liked, the shop card, Who We Are card and service cards are the next
candidates, each needing its own measurement.

## Get Involved is organised by audience, and collapses to two banners (2026-09-07)
⚠ **The two banners became two photo-top cards on 2026-09-25** - see "Get Involved: two audience
cards" below. The bullets here are history where they describe the banner.
From the 2 September review — Adrian's point, and the one the room liked most: the page opened with
six action cards and left the reader to work out which applied to them. It now asks **who you are**
before it asks what you want to do, because "you speak differently according to the audience" (Kerry).

- **Two boxes, one per audience**, each a `<details>` whose `<summary>` is a photo banner with a
  "See how" cue. Both start closed, so the page arrives as two banners.
- **One level of disclosure, deliberately.** An earlier pass had folds *inside* the boxes; nesting
  meant two clicks to reach any content, and someone who has just chosen an audience has already said
  what they want. The inner folds were removed when the boxes became collapsible.
- ⚠ **The trade is real and was accepted knowingly:** the page arrives showing nothing but two
  banners, which costs a click for the visitor who lands knowing what they want — and Kerry's list of
  the questions people actually send (`q6`) says many do. Worth watching once she sees it.
- ⚠ **Anchors must open every ancestor `<details>`, not the nearest.** `#goods` sits two levels down;
  opening one level scrolls to a section still hidden inside a closed box, which looks like a dead
  link. The inline script at the bottom of the page walks all ancestors, on load and on `hashchange`.
- **Sub-sections are `h3` under the banner's `h2`**, sized down to match, separated by a rule. Each
  reads heading → prose → content, with the way on closing the prose rather than trailing the
  section as a stranded footer.
- ⚠ **`width: 100%` on `.gi-band-media` is load-bearing.** With `aspect-ratio` set and no explicit
  width, a `min-height` makes the browser derive *width* from height — at 390px that rendered a 570px
  banner and pushed the page 200px sideways.
- The `.gi-group-box` is tinted to the page ground, **not white**: the cards inside are white and
  vanished into a white box.

## `/internal` and `/changelog` (built 2026-09-06)
Same family as the other write-ups: `noindex`, out of the sitemap, outside the password. The header's
pre-launch link points at `/internal` rather than straight at Status, because three of the write-ups
were reachable **only** from inside the one question that raised them.
- ⚠ **Listing them there does not take them off their questions.** A "Guides" section doing exactly
  that was built and removed in August — a write-up with two entry points ends up with the discussion
  happening in two places at once.
- **The changelog is curated, not generated from git.** The commit log is accurate and unreadable for
  this audience. Where a change came from one of their answers, it says so — that is the clearest
  argument for replying to the next question, and the only place they see their own input landing.
  **Update it as part of shipping**; nothing keeps it current, which is how `llms.txt` went stale.
- ⚠ **Renaming that header link is not free.** `.wrap` caps the header row at 1100px and it sat ~4px
  inside the cap, so "Status" → "Internal" — two characters — pushed every page's header from one row
  to three, at every viewport width. The gap is now `--space-6` rather than `--space-8`. Re-measure at
  1440px before adding anything to that row.

## Cards: keep what decides visible, open the rest on click (2026-09-13)
From Adrian's point on the 2 September review ("people don't like to read"), refined by the user into
the rule that actually drives the pattern: **people don't read unless they're deciding something, or
checking whether the organisation can be trusted.** So a card keeps visible the claim someone needs to
decide, and the supporting evidence opens on click.

- **`.card-more`** (global, in `Layout.astro`): a `<details>` with a teal-dark underlined summary and
  a chevron, plus `.card-more-show` / `.card-more-hide` spans so the label swaps to "Less" when open.
  Add a `.visually-hidden` span to a generic label ("More") so a screen reader hears what it is more
  *of*.
- **Why `<details>` and not a line-clamp**: no JavaScript, keyboard operable, and the hidden text
  **stays in the page**, so search engines and answer engines still read every word. Deleting the
  detail instead would have undercut the discoverability work.
- ⚠ **Never inside a card that is itself an `<a>`** — interactive content cannot nest in a link. Those
  cards get trimmed, and the detail lives on the page they link to. That is what happened to Get
  Involved's workshop and coffee cards, whose full versions were already duplicated on
  `/get-involved/corporate-partnership/`.
- **Which cards got it**: measured first — 92 cards across the site, 14 over 40 words, 52 already under
  20. First pass: Get Involved (the skills card, the two bookable offers, the four scorecard cards) and
  the shop (the fulfilment card; the "where the money goes" card was tightened instead, since it *is*
  the trust statement).
- **Deliberately left whole**: the detail pages (Corporate Partnership, Volunteer, Donate goods) — they
  *are* the "find out more" — and the donate page's payment cards, where the text is the bank details
  themselves.
- **The homepage stats band was removed**, because it repeated 1,700+ directly under the lead tile
  that already shows it. The three other `impactStat` documents with `page: "home"` (`…UTO`, `…UUT`,
  `…UVY`) were **unpublished** the same day — drafts, not deleted, so any can be republished from the
  Studio. Only `home` #1 (1,700+) stays published, feeding the tile. (The first attempt was blocked by
  Claude Code's permission check; it went through once the user explicitly asked for it.) The **donate page's stats were kept on purpose**:
  under the rule above, trust evidence matters most at the point of giving.

### The Contact page — one photo, one title size, one reading path (2026-09-13)
Many passes in one day, driven by the user, ending close to where it started. The final shape:
**Visit us** (the page's one photo) on the left; **Email us** and **Follow the shop brands** as plain
cards stacked on the right; **"Before you get in touch"** in a centred 46rem column; and **"Send us a
message"** as a plain section on that same column — heading on the questions' left edge, fields at
the form's usual 480px.
- **Details stay visible.** Address, hours and "by appointment only" are decision information, so by
  the rule above none of it goes behind a "More".
- **The Visit us title sits below the photo, not over it**, so the card reads like the plain cards
  beside it: title, then content. An overlay version (title over the sky, a top-fading tint with
  contrast measured against the real sky pixels) came out when a second photo arrived and could not
  share its position without tinting a face or the 66.
- **One title size, one heading level.** They had been 27, 19 and 35px, at h3 then h2. All five are
  now `h2.contact-title` at Get Involved's sub-section size, `clamp(1.2rem, 2vw, 1.45rem)`. No chips.
- **The columns balance exactly** with stacked email rows: at 1280, Visit us is 591px and Email us +
  gap + shop is 591px. `.brand-card { flex: 1 }` absorbs any difference; measured spare space is 0 at
  every two-column width.
- ⚠ **The Hub photo crops from the RIGHT only** (`object-position: left center`) — the 66 is at ~2–9%
  across, so a centred crop takes the first 6 off. Measured crop: 30% at 701px, 17% at 820, 8% or
  less from 901, 3% at 1280. The 66 is in frame at every width checked.
- **Tried and reverted the same day — don't redo any of these without a new reason:**
  - **FAQ and form side by side** (the user's suggestion, which I agreed to): denser, not lighter. Two
    different jobs at one level, and "before you get in touch" is a step before the form.
  - **More photos** — `support-conversation` on Email us and `shop-products` on the shop card, as
    four photo cards and later as a short 3:1 banner. The user settled on one image for now. Both are
    already published, so they are the ones to reach for if photos come back; the 32 unpublished
    photos in `../souper-troopers-media/Content/Images/{Events,Mix}` are not, since many show
    participants and consent (`q19`) is unsettled.
  - **A zig-zag** — one block per row, alternating sides. Calm, but ~580px longer, with half of every
    row empty.
  - **The zig-zag interlocked** — each block starting partway down the one before, done in pure CSS
    by having every block span two grid rows. Shorter, but these blocks range from 282 to 582px tall,
    which left a 240px hole under Email us, and opening a question moved the form on the other side.
  - **Label-left, address-right email rows** (a container query, only when every row fit). Reverted
    with the original layout: beside the new Visit us card they left ~130px of empty white under the
    shop handles. If they come back: the widest row is 447px including the gap, and ⚠ measure the
    flex items, not the text — a text range reads 404px because it misses the copy button.
- **Card names pair up**: Visit us, Email us, Send us a message. **"Follow the shop brands"
  deliberately stays**: those are the product accounts (they appear nowhere else on the site), and
  "Follow us" is the footer's label for the organisation's own.

### The Contact page, second pass (26 September)
Five changes at the user's go-ahead, from a layout review:
- **manager@'s two directory rows are one**: "Donations, drop-offs & visits" (was "Donations &
  drop-offs" and "Visits & appointments", both manager@).
- **One width**: the FAQ and form now fill the page width like the cards (first left-aligned at 46rem,
  then full width the same day at the user's call). The FAQ rows span 1,060px at 1280 but each
  answer's text is held to 46rem (`.faq-column :global(.faq-answer)`), so lines stay ~75 characters;
  the form's name and email split the row at ~520px each. Contact only - the other four pages' FAQs
  keep the component's 46rem.
- **"Follow the shop brands" left Contact** - it isn't a way to reach the organisation - and is now a
  line at the foot of `/shop` ("Follow the shop on Instagram: @troopers_coffee and
  @africanworrydolls"). Visit us and Email us sit side by side on their own; the grid areas and
  `.brand-card` styles went with it. Visit us is ~100px shorter than Email us at 1280, so it shows
  some empty card at its foot - accepted.
- **"Get directions"** under the address: a Google Maps search link built from `displayAddress()`,
  new tab. No embedded map, so no third-party cookies.
- **"Send us a message ↓"** in the hero, jumping to `#send-message` (the form's section), styled like
  Donate's "Jump to ways to give".
- Page height 1,819 → 1,747px at 1280, 2,458 → 2,284 at 390. No sideways scroll.

### The shop landing page — one lead card, edge-to-edge tiles (2026-09-13)
- ⚠ **Superseded 2026-09-24 (design brief phase 1)**: the promise card is gone. Its photo is the page's
  hero and its heading and paragraph are a plain section below, word for word; `ShopPromise.astro` was
  deleted. See "The design brief, phase 1: one photo hero".
- **The banner photo and "Every purchase pays a wage" are one card** (`.shop-promise`), drawn like
  Get Involved's audience banners at the user's request: the photo fills the card, a tint darkens it,
  and the heading and paragraph sit on it in white. The photo keeps `loading="eager"` +
  `fetchpriority="high"`: it is still the page's LCP.
  - **Shape is a floor, not fixed**: 3:1 from 701px, 16:9 on a phone, as `aspect-ratio` on a box whose
    text is in normal flow — so the card grows when the words need more room and the photo (cover)
    follows. Get Involved hides its banner blurb on small phones; this paragraph cannot go, because it
    is the page's trust statement and is said nowhere else.
  - ⚠ **Get Involved's tint does not work on this photo** — measured, not assumed, by compositing the
    real pixels with the tint under every line of text: paragraph worst 1.5–3.4:1. The photo is a
    white wall and pale wood exactly where the words sit, and white text needs roughly 0.6 of tint
    under every glyph on those pixels. So: from 701px the words are held to the left 56% and the tint
    stays at 0.66 or more until past them (0.86 → 0.78 at 45% → 0.66 at 62% → 0.14 at 86% → 0);
    on a phone the words span the photo, so the tint is near-even (0.74 → 0.68). The paragraph is
    fully white, not Get Involved's 86%. Result: paragraph worst 6.55:1 or better at every width.
    Change the stops and re-run that check.
  - ⚠ **Don't put a `max-width` on `.shop-promise-text`'s base rule.** It sits later in the sheet than
    the 701px media block and silently overrode the 56% limit, running the text onto the pale half —
    that was the whole 701px failure, not the tint.
- **No chips on the page.** "Where the money goes" and "Collection & delivery" each restated the
  heading directly beneath them — the same duplication removed from Get Involved and Contact.
- **Less text, nothing lost** (~138 → ~112 visible words). The hero line had said "made by people the
  CAST programme has supported... every purchase funds the next journey", one card above "Made in
  Cape Town by people the CAST programme has supported" under "Every purchase pays a wage". The card
  keeps it (it names the city, CAST and the Hub, and it is the trust statement); the hero now just
  names the range. Not "handmade in Cape Town": the coffee is not handmade. Tile links read "Shop →"
  rather than repeating the name one line above; the whole card is the link.
- ⚠ **Superseded 2026-09-24** - the tiles lost their card box; see "The shop grid, decluttered".
- **Category tiles: the photo runs edge to edge and takes the card's spare height**, so the text ends
  level along the bottom of the row. `.category-tile-img` is `flex: 1 0 auto` with `aspect-ratio: 4/3`
  as the floor, and the image is absolute so it follows the grown height. The tile photos are now
  requested from Sanity **uncropped, by width only** (400w/800w srcset), since the tile decides the
  crop — the old `.width(500).height(375).fit("crop")` would have been cropped twice.
  - ⚠ **`.card.category-tile { padding: 0 }` is a doubled class on purpose.** The ≤700px
    `.card { padding }` rule sits later in `Layout.astro` at the same specificity, so a plain
    `.category-tile` rule loses on phones and the photo is inset again.
  - ~~**The Gift Tags photo in Sanity is 600x166**~~ - replaced 2026-09-24 with a 1600×1200
    composite of the two pack cards.
  - Trade: across a row the titles do not line up when blurbs differ in length (the text ends level
    instead). At 1280px all three titles sit at the same height.

### Who We Are: a lead partner slot, and partner links (2026-09-13)
- **Decision 8 of the review: Woolworths at the top, with a larger banner.** The page shows **one lead
  partner** (`featured` on `partner`, "Lead partner" in the Studio) first, full width, logo beside the
  words; with none set, the page is unchanged. The featured logo frame is **320x120**, widened from
  220 on 2026-09-14 because Woolworths' wordmark is 6.5:1 and rendered 34px tall in the narrower one.
- **Woolworths is in Sanity since 2026-09-14** (`partner-woolworths`, `order: 0`, featured, linking to
  woolworths.co.za) — added at the user's call, reversing the earlier "logos come from the partner,
  never off the web" rule for this one case. The logo is the **current South African wordmark** (black
  "W" tile + WOOLWORTHS) from Wikimedia Commons, `File:Woolworths South Africa.png`, tagged
  `PD-text-logo`. That tag covers copyright only — **the trademark is still theirs**, so `q30` now
  asks Kerry to check the logo, blurb and link with Woolworths before launch. Not the Australian
  Woolworths (green "W" apple mark) — easy to grab by mistake. The blurb restates only what the site
  already says (the Woolworths Project on Corporate Partnership / Our Work, MyDifference on Get
  Involved). No Woolworths photos were used: nothing found was licensed for reuse.
- **`url` on `partner`** (the review: "each partner logo should link to that partner's own site"):
  a partner with a website becomes a link card with "Visit their site →". None have one yet — waiting
  on Kerry's revised list.
- The schema change reaches the hosted Studio by itself on the next push to `main` (the Studio
  workflow runs when `studio/**` changes).

### The header's Donate / Shop control: two links, not a menu (2026-09-14)
⚠ **Replaced 2026-09-25: two separate controls, not one pill.** Donate is `.btn-primary` (teal fill,
ink label); Shop is an outlined ghost (transparent, 1.5px `rgba(255,255,255,.7)` border, white label,
`rgba(255,255,255,.12)` on hover). 8px apart, both **44px** tall, side padding 18px on laptops and 14px
below 761px. `--header-height` is built from the 44px, so the laptop row is **68px** (plus the header's
1px border); the 64px phone header is unchanged. The cart sits beside Shop. Details worth keeping:
- **Current page: an underline under the label, inside the pill** - ink under Donate on `/donate`, teal
  under Shop on `/shop` and `/shop/...` (`aria-current="page"` on both links). Same 4px gap and 2px rule
  as the nav's underline, but drawn as a `::after` on `.support-label` so it **takes no space and the
  word stays centred in the pill** (the user's call: a layout-box underline pushed the text 3px up and
  looked off). So the pill underline sits ~3px below the nav's rather than on its line - accepted.
- **The current-page underline slides between pages** (asked for 25 September), by CSS alone. Every
  page has at most one `.current-marker` - a real `<span>` under the current nav link or inside
  Donate / Shop's label - and it carries `view-transition-name: current-marker` everywhere, so the
  existing cross-document `@view-transition` moves and stretches it from the old page's position to
  the new one's (0.35s) over the page cross-fade. Teal to ink (Donate) cross-fades as it goes.
  - **A span, not the border or an `::after`**: pseudo-elements can't be named. The nav link's border
    is now transparent and only holds the space; the marker sits exactly on it (bottom 48.39px at 1280,
    as before).
  - **Laptop only (≥761px)**: below that the nav is a hidden drop-down, its marker is `display: none`
    and the stacked menu keeps its own hairline. Where only one side has a marker (a Get Involved
    child page matches no nav item) it just fades. Firefox has no cross-document transitions yet and
    simply switches; reduced motion switches the whole transition off.
  - ⚠ **Only one element per page may carry the name** - if two do, the browser skips the whole
    transition. Anything new that marks "current" should reuse `.current-marker`, not add a second.
  - Verified in Chromium at 1280: `::view-transition-group(current-marker)` animates on About → Our
    Work → Shop → Donate → Contact. Not yet seen in real Safari (18.2+ supports it).
- **Labels use the nav's type, 0.95rem / 1.5.** The spec said "1rem / 24px, the nav's size"; the nav
  is actually 0.95rem, so the labels follow the nav. If 1rem is wanted, change both together.
- **All three sit in `.header-actions`**, so they wrap as one group: loose, the cart dropped onto a row
  of its own at 962-1019px. `.header-actions` carries the laptop `margin-left: auto` (the slack before
  Donate) and the phone `order: 1`; on phones its gap is `--space-3`, the row's own, or the menu button
  falls off at 320px. The homepage's hide-until-scrolled rule still targets `.support-menu` (a
  descendant selector), so it hides Donate and Shop together and **the cart stays**.
- **Width**: 93 + 8 + 76px at 1280. The row fits on one line from **~1,037px**; below that the
  `.header-inner` is 136px at 778-1036 and 189px at 762-776, which is what `--hero-clearance`'s
  137 / 190 overrides are fitted to. Re-measure in 2px steps after any change.
- **`.support-menu .header-shop`, not `.header-shop`**: the site-wide `.btn` rule comes later in the sheet
  and at equal specificity replaced the white border with its transparent one.
- The 1.5px border renders 1px on standard-density screens (Chrome rounds down); fine on retina.
- `scripts/check-hero-contrast.playwright.js` now measures the Shop label too (white on the photo):
  1,233 lines, none failing.
- Known and pre-existing (the pill did it too): at 320-340px the menu button wraps below the row.

The notes below describe the pill.
The review made the header CTA Donate / Shop (Adrian: people should see the word "Shop"). It was built
as a `<details>` menu whose panel offered the two destinations; the user pointed out that a menu which
only ever chooses between two places costs a click for nothing. It is now **two links sharing one teal
pill** (`.support-menu`), with a hairline divider and a per-half hover.
- **Lost, knowingly**: the one-line descriptions in the panel ("Support the work directly", "…every
  purchase pays a wage"). The shop page leads with that line itself.
- ⚠ **Width is budgeted**: ~162px against the menu pill's 163px (15px padding per side of each half).
  The header row sits at `.wrap`'s 1100px cap with no slack, so a longer label or more padding wraps
  every page's header.
- ⚠ **The ≤760px rules key on `.support-menu` as a direct child of `.header-inner`** — order, and the
  homepage's hide-until-the-hero-Donate-scrolls-away. The "show" rule must be `inline-flex`, not
  `inline-block`, or the halves stack.
- Strictly this is a **segmented pair**, not a "split button" (which conventionally means a main action
  plus an arrow that opens a menu).

### Donate page: EFT leads, and less to read (2026-09-14)
From the review's "too much copy" point, and the user's "less wordy, more exciting". Visible words
went from roughly 600 to 297 (measured as `main.innerText` with the FAQ closed), and the page is
~340px shorter at 1280 - mostly by trimming rather than hiding.
- **Zapper removed** (review decision 7; Kerry "99.9% positive" they moved to SnapScan). The QR image
  and the decoded `zapperCode` constant went with it — both are in git history if it ever returns,
  and the constant's comment explains why it had to be decoded from the QR rather than looked up.
- **EFT is a full-width lead card** (words and button left, bank details right, teal top rule) above
  a 2x2 of the other four; one column below 700px. Each card's control sits in a `.pay-action` block
  with `margin-top: auto`, so buttons in a row line up. Two rejected layouts, for the record: EFT
  spanning two rows of a three-column grid left a tall empty gap in the EFT card (its content is
  shorter than two rows), and four across leaves a ~197px content box at 1100px, narrower than the
  "Set up a debit order" button. SnapScan's QR (128px) sits beside its button so its card matches
  its row.
- **Kept fully visible**: bank details, both email routes (now as two short labelled lines), the
  PayFast amount, the SnapScan QR, and the stats band (trust evidence at the point of giving — see
  the cards rule below). **Collapsed**: only the FAQ (`collapsible`).
- **Section badges dropped**, as on Contact and the shop — each repeated its heading.
- **"Other ways to help" are two whole-card photo links** (`goods/food.jpg`, `workshop-craft.jpg`
  — not `shop-products.jpg`, which is already on the shop page and the homepage). Contrast is by
  bound rather than pixel sampling: the scrim is ≥0.6 wherever text can sit, which puts white type
  at ≥4.6:1 even over a pure white pixel.
- **The hero has a "Jump to ways to give" link**, white on the ink hero (teal-dark there is 3.3:1).
  On a phone the payment cards start ~1,000px down, below the tiles and stats.

### Success-story videos (2026-09-14)
`successStory.video` (optional URL, YouTube or Vimeo only — validated in the Studio) renders through
`src/components/StoryVideo.astro` on the Our Work story cards and the homepage stories band.
- **A click-to-load facade**: a still plus a play button; the provider's iframe is created only on
  click, so a page of stories costs one thumbnail per video rather than a player each. YouTube uses
  the `youtube-nocookie.com` host. Vimeo has no derivable thumbnail, so `src/lib/video.ts` asks its
  oEmbed endpoint at build time; a failure there costs only the still.
- **Unlisted Vimeo links carry a privacy hash** (`vimeo.com/123/abcdef` or `?h=`), which is passed
  through — without it the player refuses to play.
- **Deliberately no placeholder frames.** A story without a video looks exactly as before; an
  unrecognised URL falls back to a plain "Watch the video" link rather than vanishing.
- The component's styles are `is:global` because the iframe is created by script and never gets the
  scoped attribute.

### Homepage: the hero fills the first screen (2026-09-14)
⚠ **Reverted 2026-09-24, at the user's call**: with the still mural, the full-screen box read oddly
(mostly close-up wall), so the hero is back to its natural height - 637px at 1280, 530px at 390. It
returns with the video: the CSS is in commit `37ab492`, and the comment on `.hero-photo` lists it.
The review's agreed mechanism ("fills the vertical space on landing"), done with the mural rather than
waiting for the video, which drops into the same box. `.hero-photo` is a flex column with
`min-height: 100svh` (a `100vh` line first as the fallback); svh, because on phones vh includes the
area under the browser toolbar. Text is centred on laptops and sits at the foot on phones - centred
text at 390px left ~200px of empty close-up mural beneath it.
- The "Choose your path" chip and three of the CAST paragraph's four sentences went at the same time
  (the rest is on Our Work). `q28` on the status page now carries a draft of three pillars, built only
  from lines the site already uses, and `q31` asks for Shan's Shmiley carousel, which Kerry offered on
  the call for the homepage.

### Site-wide repetition pass (2026-09-14)
Method: `repeat.py` in the session scratchpad (not committed) pulls `<main>` text from every public
page in `dist/` (product pages excluded - they are template-driven), then lists identical sentences on
two or more pages and passages sharing two or more six-word runs. Re-run it after large copy changes;
it is ~40 lines and takes a second.
- **Cut** - repetition *within* one page, plus copies between a parent and its child page: Volunteer
  said "what you'd like to do and when" three times; Corporate Partnership listed the donated services
  twice; Donate goods repeated its FAQ in prose; Get Involved's skills card "More" was the child page's
  card word for word; About repeated Our Work's Souper Squad activity list and the footer's NPO / PBO /
  B-BBEE line; Donate's first two answers both said "for the full value".
- **Who We Are, the same day (the user's call):** every section chip removed, and each section is
  titled with what its chip said (Our mission, How we began, How we work, A business not just a
  charity, Meet the team, Partners & supporters, In the news). "The Humanity Hub" stays the Hub
  section's title since it is a name, not a label. ⚠ "Dignity, love and respect" - the motto, and
  the old How we work title - now opens that section's paragraph; nothing else on the page says it,
  so don't trim it away. The Squad section's title no longer names Shmiley (decision 1).
- **Who We Are, second pass the same day** (815 → 563 visible words, 5,752 → 5,230px at 1280):
  - ⚠ **The opening card and `.about-top` were replaced on 2026-09-24** by the shared photo hero
    (design brief phase 1); the two bullets below are history.
  - **Opens on a card like the shop's** "Every purchase pays a wage": the Hub exterior fills a
    rounded card (3:1 from 701px, 16:9 below), tinted on the left, "Who We Are" and the opening line
    in white. Its own markup and styles rather than `ShopPromise.astro`, because the tint is measured
    per photo. The shop's stops pass on this photo too: heading ≥7.95:1, paragraph ≥7.2:1 at nine
    widths, measured on real pixels with `tint2.mjs` (scratchpad; a generalised `tint.mjs` that
    samples text line boxes rather than block boxes and counts element opacity). The building, not
    people, because q19 (consent) is unsettled; `alt=""` since Contact carries the described copy.
  - ⚠ **`.about-top` gives the first section 48px (32px on phones) of top padding.** `main` spaces
    sections with `gap`, which puts nothing above the first, so a card sitting first on a page is
    flush against the sticky header. Pages that open on an ink `.page-hero` never showed it.
  - ⚠ **`.section-intro.statement` is the centred, larger variant** - the mission uses it. It was
    removed by mistake earlier the same day on the claim it had no styles; a grep for `^\.statement`
    misses the compound selector.
  - **The flip card is a shared component since 2026-09-25: `src/components/FlipCard.astro`**
    (props `id`, `label`, `name`, `as`; `front` / `back` slots), used by the partner wall and by Get
    Involved's four B-BBEE scorecard cards ("How it counts"; 4 across, 2 below 901px, 1 below 561px -
    their backs carry up to 35 words). The ⋯ button became a text label over the `.card-cta` wedge,
    and the faces gained the `.card-cta` hairline edge and shadow so they hold on the light page.
    The details below describe the first version.
  - ~~**Partners are a logo wall** of `<details>` tiles~~ **Flip cards since 2026-09-25** (the user's
    call: opening a tile grew it alone and pushed every row down). Every partner but the lead one is a
    card - logo and name on the front; the name again, the blurb and any website link on the back -
    turned over by a 32px ⋯ button in its corner (✕ on the back). A grid the same width as the lead
    card: 5 across, 3 below 901px, 2 below 561px, `grid-auto-rows: 1fr` so the wall is even.
    - Both faces share one grid cell, so a card is as tall as its taller face and turning it moves
      nothing. The button is outside both faces, so it stays on top and the back's link never nests
      in a control.
    - Both faces stay in the page (search reads every blurb); the back is `inert` while it faces
      away, the button carries `aria-expanded`. Buttons ship `hidden` and the script unhides them.
      Reduced motion: the back fades in, no rotation.
    - The flip card was weighed against showing the blurbs outright and against logos only; it won
      on keeping the section light on text while keeping the detail one click away. **Not yet seen
      in Safari**, where 3D flips most often misbehave (`-webkit-backface-visibility` is set).
    - ⚠ The dev server once kept serving the old scoped CSS after this edit - if a change to a
      page's `<style>` shows no effect, touch the file and reload before debugging.
  - **The supporters list is a `<details>`** behind its existing heading; ~~**How we began** shows
    its first sentence and puts the rest in a `.card-more`~~ (reversed 2026-09-25, see below); **How
    we work** ends on the CAST link alone.
  - **How we began, since 2026-09-25**: all three paragraphs in order (the middle one no longer behind a
    "More"; no wording changed), beside Kerry's portrait. `.began` is a 5fr / 7fr grid from 761px,
    48px gap, vertically centred; stacked below with the photo first. The text column reuses
    `.section-intro` so its heading and colour match the page's other sections.
    - The photo is her `teamMember` portrait (found by name, not position), 900×600, so it shows twice
      on the page and is soft on large screens. `q36` asks Shan for a 2014 soup-days photo and a
      larger portrait; an early photo is the better fix, since Meet the team keeps the portrait.
    - Cropped 4:5 on laptops, 4:3 on phones, at `object-position: 38% 30%` rather than the 50% asked
      for: her face sits ~37% across the 3:2 photo, so 50% trims her hair on the left. Face checked at
      1280, 761, 390 and 360; no sideways scroll.
    - Caption comes from the team card (`name, role`): "Kerry Hoffman, Founder and Executive
      Director". It's ink at 0.7, above the 0.65 floor.
- **Kept, deliberately** - don't "fix" these on a future pass:
  - FAQ answers restating facts on each giving page (PBO, 18A, the address). Each answer has to make
    sense extracted alone - the LLM rule above - and they are collapsed now, so a reader meets them
    only by asking.
  - "at the Humanity Hub in Woodstock, Cape Town" in each page's opening paragraph: the same rule.
  - Link labels and shop tiles that preview their category pages: navigation, not content.
  - Featured success stories on both the homepage and Our Work: the `featured` flag exists for it.
  - "from a first conversation to a first pay cheque" on Donate and Get Involved (and "to a job" on the
    homepage): a tagline, once per page.
  - The B-BBEE disclaimer lines wherever B-BBEE figures appear.
  - The homepage shop band and the shop page share one phrase ("people the CAST programme has
    supported"); the rest of each paragraph differs, per the parent/child rule.

### The Humanity Hub name — with Kerry's board on 28 September 2026 (updated 2026-09-21)
The user remembered the review as having decided to move from "Souper Troopers" to "the Humanity Hub".
It didn't: the minutes carry it as **not decided**, "a strategy question, not a website question", with
Hilton's condition that "there's going to be no changes made unless there's a unanimous excitement
about it"; Kerry to brief her board. What doesn't pre-empt it was done on 2026-09-06 (titles,
descriptions, NGO data).
- **Three opening lines changed on 2026-09-14, at the user's call.** They read more certainty in the
  meeting than the minutes record, and judged a reversal cheap. The homepage hero paragraph, the Who
  We Are hero and the Donate hero now lead with the Hub. Each was shown to the user word for word
  first.
- **The header name became a lockup the same day, also at the user's call**: "The Humanity Hub" with
  "by Souper Troopers" beneath it, beside the unchanged logo (`.brand-name` in `Layout.astro`). The
  "by" line keeps the tie to the logo and to the registered name donors see on bank statements.
  - ⚠ **Width is budgeted to the pixel.** The title is 0.97rem so the block is 140px wide, exactly what
    the one-line "Souper Troopers" took. At 16px it was 144px, and those 4px moved the point where
    the header wraps onto two rows up past 1080px (measured). Header height is unchanged at every
    width, since the two lines total ~32px beside a 44px logo.
  - Phones still show the logo alone: `.brand span` is hidden below 761px, as before.
  - The link now carries `aria-label="The Humanity Hub by Souper Troopers - home"` and the logo has
    `alt=""`. Before, its accessible name was the alt plus the words - "Souper Troopers Souper
    Troopers".
- ⚠ **Still untouched until the board decides and a logo exists (`q29`)**: the logo itself, page
  titles and their `" - Souper Troopers"` suffix, the footer, the NGO `name`, and how `llms.txt`
  names the organisation. `q29`'s body says exactly this, so change the two together.
- **21 September: Kerry takes it to her board on 28 September**, after speaking to her colleague
  Karen. Her own wording is what the site already does - *"promoting the Humanity Hub by Souper
  Troopers, and… our social enterprise and product is Shmiley by Souper Troopers"* - and
  **soupertroopers.org stays the address**. So this is close to settled, but not settled.
- ⚠ **A Humanity Hub logo already exists**, painted on the building in purple, designed to sit with
  the Souper Troopers identity; Kerry is unsure whether to keep it. `q29` asks *who would design*
  one, which is now the wrong question - **ask Kerry for the existing file first**.
- Shan's caution, worth keeping in view: two names can confuse newcomers, *"people generally just
  want one name."*
`q29` asks who would design a Humanity Hub logo if the name moves.

### Homepage: a shop band, one fewer Donate ask (2026-09-13)
Two things from the 2 September transcript that the minutes' actions had not carried:
- **Kerry asked for the homepage to "speak to our social enterprise"** (~42 min; Adrian made the same
  point). The small "Buy something" tile became a full-width band after "Choose your path":
  "Every purchase pays a wage" on the shop photo, linking to `/shop`. Branded Souper Troopers, not
  Shmiley (decision 1). The path grid went from three columns to two so Volunteer and Partner don't
  leave an empty slot; `.path-grid` is used only on the homepage.
- **The closing "Every story here started…" band was removed** — the third Donate ask on the page,
  with Donate / Shop always in the header too. Stephen had flagged it himself on the call ("calls to
  action to donate are kind of littered throughout"). ⚠ **The hero's Donate button must stay**: the
  mobile header's Donate appears only once that button has scrolled away.
- ⚠ **Superseded 2026-09-24**: the shop band left the homepage for the pillars row (next section),
  and later the same day `ShopPromise.astro` was deleted when the shop's photo became its hero.
- **`src/components/ShopPromise.astro` is shared by the shop and the homepage** — one component, so
  the measured tint (see "The shop landing page") can't drift between copies. `eager` only on the
  shop, where it is the LCP image; lazy on the homepage. ⚠ **Each page passes its own paragraph**
  (the slot): the headline is shared, the words are not, per the parent/child rule. The homepage's
  line is stitched only from phrases the site already uses. Contrast re-measured on both pages:
  homepage paragraph worst 6.60:1, link 6.55:1; the shop unchanged.

### Homepage: three pillars, then how to get involved (2026-09-24) - a draft for the 30th
Built so the 30 September review reacts to something concrete, on the 21 September minutes ("the
homepage is still the least resolved part") and q28's first try at three pillars. Order is now
**hero → three pillars → How to get involved → success stories**, down from five sections.
- **The pillars** (`pillars` array in `index.astro`): The Humanity Hub → `/about#humanity-hub` (an
  anchor added to that section for it), The CAST programme → `/our-work`, Every purchase pays a wage
  → `/shop`. Every line is wording the site already used; the user approved it word for word.
- **They replace two whole sections**: the CAST photo-and-text block and the `ShopPromise` band. The
  CAST photo moved into its card; the "Connect. Assess. Support. Transform." heading is gone from
  the homepage (Our Work carries it).
- **Photo on top, text on white beneath, no text on any photo** - Adrian's "too dark" point, and it
  means no per-photo contrast to measure. Whole-card links like the shop's category tiles;
  `.card.pillar` is a doubled class for the same ≤700px padding reason. Three across above 900px;
  **sideways (photo 42% beside text) from 561 to 900px**, because two across would strand the third
  card; stacked below. The Hub photo crops from the right, like Contact, to keep the 66.
- **"How to get involved"** is Kerry's phrase from the 21st, replacing "However you want to help,
  there's a clear next step"; the heading is larger and the tiles taller (280px) for her "big and
  obvious". `#get-involved` is unchanged, so the hero's "Or see how else you can help" still lands.
- Checked at 390, 760 and 1280: no sideways scroll; the three cards are one height (451px at 1280).
  Phone page height 4,506px. **If it reads long on a phone**, 16:9 phone photos is the first lever.
- It is a draft: q28 now says so and asks for a reaction rather than a list.

### The design brief, phase 1: one photo hero (2026-09-24)
`docs/design-brief-2026-09-24.md` §3.1 and §7 step 1. Built while the user was away and reviewed; published
2026-09-25 (`10623cf`). Phase 2 follows below.
- **`src/components/PhotoHero.astro`** is now every public page's hero, with `<Layout heroOverlay>`:
  the photo full-bleed behind the transparent header, the tint, the words bottom-left in white. The
  parallax and header-fade script moved into it from `index.astro`. Sizes: `home` (natural height,
  unchanged), `page` (`max(360px, 56vh)`, `max(300px, 45svh)` on a phone - 504px at 1280x900) and
  `band` (220px below the header, 180px on a phone) for child, product and order pages. `.page-hero`
  is left for internal pages only; the 404 keeps no hero on purpose (see its comment).
- **Photos, per the brief's table**: mural (home), Hub exterior (Who We Are, Contact - crops from the
  right to keep the 66), `support-conversation` (Our Work, Get Involved, Volunteer, Donate goods),
  `partner-visit` (Donate, Corporate partnership), `shop-products` (shop, category, product, order
  pages). `partner-visit` was a 1600px copy; regenerated at 2400px from Shan's 5472px original
  (`Extra/Images/Events/22-IMG_9554.jpg`) on 25 September - same frame, sharper.
- **Inner heroes have a 12% overhang and a 0.1 parallax, not the homepage's 35% / 0.3.** At rest a
  hero shows the photo *below* its overhang, and at 35% a wide inner hero cut both people's heads
  off on Our Work. `support-conversation` is also anchored `center 5%`.
- **The tint was re-measured and strengthened** - the homepage's own tint failed the check
  (paragraph 2.3:1 on a phone, nav 2.7:1). Two layers: a top band behind the floating header, and the
  ink-to-teal sweep kept at 0.72+ across the text column; below 900px a near-even 0.74-0.8. Result:
  **1,207 lines of hero and header text on 14 pages at 8 widths (360-1440), zero below threshold** -
  worst body 4.72:1, worst h1 4.41:1 (the yellow "human"), worst nav 4.71:1. The check is
  `scripts/check-hero-contrast.playwright.js` (a Playwright MCP snippet - see its header); re-run it
  for any tint or photo change.
- **On a photo, the current nav link is white with its teal underline**, not teal text: teal text
  measured 1.6-2.8:1 there. Breadcrumbs (0.85 / 0.92), the category back-link and the homepage's
  secondary link were raised for the same reason.
- **`--hero-clearance`** (in `:root`) is how far hero text starts below the top. It equals
  `--header-height` except in the 761-1085px wrap band, where the header is 204px (to 833) or 145px
  (to 1077) and, now floating over the hero, covered the breadcrumbs. Boundaries rounded outward, so
  a mistake costs space rather than overlap. `--header-height` itself is untouched.
- **The mobile Donate/Shop hide-until-scrolled is homepage-only now**, via `<Layout heroDonate>` →
  `.hero-has-donate`. Without the scope every inner page would have hidden it on phones.
- **Contact's Visit us card lost its photo** (it moved into the hero, with its descriptive alt text).
- **Hero `srcset` is 640/800/1280/1600/2400w.** 480 made the homepage mural smaller than a pillar
  photo in LCP's sums, so the lazy pillar became the LCP element (868 → 1,352ms at 390); 1280 stops a
  1280 screen being sent 1600.
- **Measured** on production builds of `HEAD` vs this (1.5Mbps / 150ms / 4x CPU, 3 runs interleaved,
  6s window): LCP `/` 860 → 796ms (390), 780 → 784 (1280); `/about/` 912 → 896, 916 → 904; `/shop/`
  1,580 → 776 (390), 1,608 → 1,660 (1280, run ranges overlap). CLS 0 everywhere. Header height
  identical on all 12 pages at 390 and 1280. No sideways scroll.
- **Known, not fixed**: without JavaScript the floating header stays transparent after the hero, so
  the white nav sits on the light page - true of the homepage since it had this header, now of every
  page. Hero lines over 20 words (the brief's cap) were left as they are, since cutting them is a
  copy change: Who We Are (22) and Donate (23).

### Inner heroes: words centred, and a little more air (2026-09-25)
Brief §3.1, "Where the words sit". `size="page"` heroes are `justify-content: center` with padding
`calc(var(--hero-clearance) + var(--header-height) * 0.5)` on top and `var(--header-height) * 0.5`
underneath, so the content sits exactly in the middle of the photo below the header; `h1` margin 18px.
`size="band"` keeps the foot anchoring with 56px padding below and a 14px `h1` margin.
- **Then 40px lower, with more air under the title** (same day, trialled on About and approved): an
  extra 80px of top padding, so the words sit 40px below centre, and the page `h1` margin 18 -> 28px.
  At 1280: 192px of photo above the words, 113px below (Shop 205 / 126, Donate 174 / 95). On phones
  the words end 32-61px above the photo's foot - Donate is the tightest.
- ⚠ **Half the *header height*, not half the clearance.** In the 761-1045px wrap band the clearance is
  137-190px, and 1.5x of it pushed the words far down the photo.
- Measured at 1280: equal space above and below the words on every page hero (e.g. /about/ 157 /
  158px); bands 56px under the words at 390 and 1280. No sideways scroll on the twelve pages.
- **Faces**: moving the words to the middle put Donate's paragraph under her chin at 1280, so Donate
  gained `zoom={1.9}` (Corporate partnership uses 1.7). Clear at 1024-1440; at 901 the line's end
  meets her hair, not her face. Our Work, Get Involved and its children were already clear.
- Hero contrast after: 1,216 lines, none failing.
- ⚠ **Superseded later the same day: page heroes are a quarter shorter** (the user: they took "a
  little too much vertical space"). Laptops (761px up): `min-height: max(260px, 42vh)` (was
  `max(360px, 56vh)`) and padding `hero-clearance + 40px` / `24px`, so the 80px nudge and the
  half-header padding above are gone. 378px at 1440x900 (was 504), 336 at 1280x800 (was 448). A third
  off (37vh) was tried first and cropped Our Work's two people too tightly; the user called 42vh
  "the perfect height". Phones and bands unchanged. Who We Are's photo moved to `center 58%` (was
  78%) so the faces show above/beside the words. Contrast: 1,216 lines, none failing.
- **Donate's hero is `hub-circle.jpg` since 12 October** (Shan's pick: `Extra/Images/Mix/IMG_7982 (1).jpg`,
  a group talking at the Hub, 4000px copy), `inset={0.64}` like Our Work, `center 4%` so the standing
  man's head isn't cut off. **The photo starts below the header on this page only** (scoped
  `:global` rules in `donate.astro`, the user's call the same day): the Donate / Shop buttons had sat
  over his head. Laptops push `.hero-bg` down by `--header-height` and grow the hero by the same;
  tablets (761-900) by `--hero-clearance` (the wrapped header); phones shift the fade layout down one
  header height. Contrast 77 lines at 8 widths, worst body 4.84:1. `hub-visit.jpg` (the IMG_8600 below)
  was deleted as unused. History follows.
- **Donate's hero is IMG_8600 since 25 September** (`src/assets/images/hub-visit.jpg`, from
  `Extra/Images/Mix`: two visitors meeting a group at the Hub, the art wall behind), replacing
  `partner-visit` (still used on Get Involved and Corporate partnership). `center 30%`, no zoom.
  - ⚠ **Kept knowingly with faces near the words - the user's call** ("I still prefer it"). Three
    faces fill the middle of the frame and the words cover the left ~60%, so no zoom or position
    tried kept every face clear at every width; measured, one face overlaps a line of text at each
    width. Don't "fix" it by swapping the photo back without asking.
  - ⚠ **The file is cropped to the top 2150px of the original**, ending above the seated man on the
    right and the head in the foreground: it's unclear whether he is the man from IMG_9953 we must not
    show. Keep that crop if the asset is ever regenerated.
  - Contrast: 1,216 lines, none failing; Donate's worst body 5.23:1.

### The design brief, phase 2: surfaces and components (2026-09-25)
`docs/design-brief-2026-09-24.md` §3.2-3.3 and §7 step 2. Reviewed and published 2026-09-25 (`32a66f7`).
- **Section chips are gone from every public page** (Home, Our Work, the three Get Involved child
  pages were the last). The 404's "Error 404" pill is left.
- **The teal-red gradient (`.stories-band`) is retired.** Homepage: one story (the first featured) in
  Our Work's card shape on the page ground, with "More stories on Our Work →" (to `#stories`, an id
  added there); the "Some of the people below…" line went with the other two stories. Who We Are:
  "How we began" is a plain section.
- **One dark band per page besides the footer, and the hero photo doesn't count**: Our Work keeps the
  CAST stage (~~then~~ - white since 2026-09-25, so Our Work now has none); `.impact-band` is now white with ink figures on Our Work and Donate. Who We Are keeps
  its ink partners band (`.dark-band`, unchanged).
- **Cards: one white card, one photo card.** Homepage "How to get involved" is three equal white cards
  (the 4px teal top rule they first had was removed on 25 September - plain white is the site's
  one card style; the Donate page's EFT card keeps its rule as the page's lead). The solid-teal and pale-teal tiles and their BrushRings went
  (`BrushRing.astro` deleted, unused). Photo cards are photo on top, words on white beneath, never
  words on the photo: Our Work's service cards, Donate's "What your donation funds" tiles (and Get
  Involved's goods tiles, same `.goods-tile` class), Donate's "Other ways to help". That retires three
  per-photo contrast measurements. On a phone, service cards put the photo beside the words and goods
  tiles go two across - one-per-row photo cards added 600-1,500px to those pages.
- **Volunteer's "ways" are white cards** (were hairline boxes). **The Worry Dolls custom/wholesale box
  is the left-rule callout** (was dashed) - the site's one callout style, as on the handmade note.
- **Buttons: three styles.** The homepage hero's white pill is now `.btn-primary` (the `.hero
  .btn-primary` white override is gone). Get Involved's "See how" was a translucent pill (a fifth
  style); it is now an underlined white link with its chevron.
- **Closing CTA rows are gone** - Who We Are's "Be part of someone's next chapter" card and the button
  rows on Donate goods and Corporate partnership. ⚠ **Two closings stayed as plain sections**, because
  they are the page's only email route: Volunteer's "Ready when you are" and Corporate's "Start with a
  conversation" (its "other ways to get involved" words now link to `/get-involved`, since the button
  that carried that link went). Donate goods' panel went entirely - its email is in the opening
  paragraph.
- ~~**Get Involved's banners are back on the dark tint**~~ (superseded 2026-09-25: the banners are photo-top cards, no tint), the heroes' sweep plus a bottom band under
  the cue, near-even on phones. Measured (62 lines, 360-1440): worst body 5.89:1, headings 5.07:1.
- Dead CSS removed with it: the `.path-*` tiles, `.stories-band`/`.story-card` family, `.btn-on-tile`.
- **Not done here**: §3.4 typography and spacing (one h2 scale, one section gap) - the brief's
  sequence doesn't assign it a phase; and the copy items in §4 (Who We Are's three CAST cards, one line
  per route in Get Involved's banners), which are phase 3.
- Page heights at 390: Home 3,404 (was 4,192 before phase 1), Donate 4,749 (5,032), Our Work 5,757
  (5,383 - the service-card photos), Who We Are 8,488 (8,751). No sideways scroll on any of the 12.

### Homepage: "People, not just statistics" is one featured quote (2026-09-25)
Replaced the single story card. No card box: a round portrait (240px, 160px stacked below 761px)
beside the h2 at 1.5rem, the quote as a `<blockquote>` at `clamp(1.6rem, 3.2vw, 2.4rem)` / 600, then
"**name** - story line" (`body`) and "More stories on Our Work →". No wording changed.
- **Story**: the first featured `successStory`. **Portrait**: the matching `teamMember`'s photo,
  matched on first name plus surname when the story gives one - the story says "Odette Sue Oliver",
  the team card "Odette Oliver". Cropped square from Sanity (480px for retina); Odette's is a 600×600
  original and already public on Meet the team.
- **Fallbacks**: a story with a `video` shows the `StoryVideo` still in the circle instead (its 16:9
  box and margin are overridden to fill it, play button centred) - **not yet seen with a real
  video**, since no story has one; no video and no portrait gives the quote alone, one column.
- Checked at 390 and 1280: no sideways scroll.

### The design brief, phase 3: the copy pass (2026-09-25)
`docs/design-brief-2026-09-24.md` §3.4-3.5 and §4. On `dev`, stopped for review; not published.
**Only cuts, moves and links - no sentence was reworded** except where a cut clause had to be closed
up (three sentences, below). The full before/after text diff went to the user with the phase report, before publishing.
- **Children lose their opening restatement**: Volunteer's opening no longer lists the four things
  volunteers do (the cards below do); Donate goods' no longer lists the goods (its "Nine things worth
  bringing" does); Corporate's no longer names the four ways (its cards do). The organisation and
  "at the Humanity Hub in Woodstock, Cape Town" stay in each opening.
- **The address has one home, Contact (plus the footer).** On Volunteer and Donate goods the address
  line became "Address and opening hours →" (to `/contact`) - the one new phrase in this phase.
  Elsewhere the address words stay and become a link to Contact: Who We Are's Hub paragraph, Get
  Involved's goods line, `/shop`'s collection line, order-confirmed. FAQ answers keep it (they must
  survive extraction alone).
- **Get Involved routes people while closed**: one line of links under each banner (`.gi-routes`),
  labelled with the section's own headings, hidden once that banner is open. Outside the `<summary>`
  on purpose - links inside it are unreachable for some screen readers. Visible words 57 → 75.
- **Word budgets by moving, not cutting**: the second paragraph opens on click (`.card-more`) for Who
  We Are's Hub and Squad intros, the four Corporate cards, and two Volunteer cards (first sentence
  visible). Visible words: Who We Are 542 → 475, Volunteer 319 → 261, Corporate 562 → 455, Donate goods
  347 → 330. Total words in the page barely change (the More/Less labels add a few).
- **Deliberately not done, and why**:
  - Who We Are's three "How we work" cards are **principles** ("A hand up, not a handout"…), not the
    CAST steps the brief took them for, and appear nowhere else - cutting them would lose content.
  - Link cards over 25 words (Get Involved's MyDifference, workshops, coffee; the Woolworths lead
    card): a "More" can't sit inside a link, so shortening them means rewording - the client's.
  - Our Mission (33), `/shop`'s promise (33), the Souper Squad service card (32): within a few words.
  - Donate's "Section 18A" stat card is Sanity content; removing it is an unpublish, not an edit.
  - Contact's Visit us (address and hours stay visible, by rule) and the success stories.

### The tint: dark, held to the text side, fading to nothing (2026-09-25)
The design brief changed on 25 September (`24b2d75`, tint bullet in §3.1): **the pale wash is
dropped and there is no phase 4**. Adrian's "too dark" was the *ground* - ink slabs, dark bands,
dark-tinted cards - which phases 1-2 removed; the wash erased the photo where the eye lands and read
as faded. Where no text needs a photo behind it, the photo-top card is the answer.
- The hero tint (`.hero-scrim`, desktop) is now an ink sweep held at 0.72+ to 68% of the width and
  fading to **nothing** by 92% - the teal wash that sat on the right is gone. The top band behind
  the floating header stays (the nav is text on the photo too). Phones and tablets to 900px keep the
  near-even tint, since the words span the photo there. Get Involved's banners: the same sweep
  (to 0 by 82%) plus a small radial darkening under the bottom-right "See how" cue.
- Measured: 1,207 hero/header lines on 14 pages at 8 widths, none failing (worst body 4.92:1,
  worst h1 4.47:1 - the yellow "human"); banners 62 lines, worst 4.67:1. The first try faded from
  62% and failed one line: Volunteer's hero line runs to ~70% of the width at 1024px.
- The dormant `gi-tint-light` CSS was deleted. The pale-wash build (header on off-white, dark logo,
  one flag) exists only on a **local, unpushed `light-tint` branch** (`643e60d`) - ink hero text
  passed there too; only the amber "Internal" link failed. Nothing depends on it.

### The cart drawer was trapped in the header (fixed 11 November 2026)
On staging's homepage only, the cart opened as a 68px strip: the trial's frosted header had
`backdrop-filter` on `.site-header` itself, and a `backdrop-filter` (like `filter` or `transform`)
on an ancestor becomes the containing block for `position: fixed` children - the drawer lives inside
the header. The frost is now drawn by `.site-header-overlay::before`. ⚠ Never put `backdrop-filter`,
`filter` or `transform` on the header. Same day: the newsletter corner card's z-index went 900 -> 90
(under the header's 100), since it sat on top of the open cart drawer and the phone menu.

### Our Work banner crop (10 November 2026)
Stephen: on wide screens the woman on the right was a head with no shoulders, "floating". The photo
now sits at `center 40%` (was 25%), so her shoulders and arm show; both faces stay whole and clear
of the words at 1101-1920 and on phones. **761-1100px keeps 25%** (scoped CSS in `our-work.astro`,
`!important` over PhotoHero's inline object-position): there the banner is taller for its width and
40% pushed the left woman's face under the header band. Contrast unchanged (heading and text 10:1
or better). ⚠ **Not part of the home hero trial** - it goes live on the next publish whatever
happens to `lightHero`.

### Trial on staging: a lighter home hero (22 October 2026)
⚠ **On `dev` (staging) only, NOT to be published until Kerry / Adrian sign off.** Anyone publishing
`dev` -> `main` must either have that sign-off or first revert the trial - drop `lightHero` from the
`PhotoHero` in `index.astro` (one change; every rule is scoped to `.photo-hero--light` in
`Layout.astro`). Name it whenever unpublished commits are reported.
- **Why**: Adrian at the 21 October review - the home page felt dark. The 100deg ink sweep darkened
  ~70% of the photo's width, faces included.
- **Now (10 November, Stephen's picks)**: no tint over the photo. The words sit in a **frosted-glass
  panel** at the bottom-left: the site's card radius and shadow, an 8px backdrop blur under a 45%
  off-white tint (94% without backdrop-filter), a light hairline, ink words, "human" in the darker
  Hub purple (`--hub-purple-dark`; the brand purple was 2.9:1 at 1024). **The header is the other
  pages' header without the band under it**: white text on a plain 75% ink bar at rest (no blur),
  fading to solid ink on scroll. On laptops the words sit lower (padding-top 46vh) and smaller (h1
  `clamp(1.9rem, 3.3vw, 2.5rem)`, 30ch; p 60ch). Portrait screens: no panel - the photo fades into the
  off-white with the words beneath it in ink. **Every other page is unchanged from live** (dark
  banner, transparent header fading to ink); the page swap between them was checked.
- ⚠ **The headline's final full stop was removed** ("...Together, we are the change", Stephen, 10
  November). That is in `index.astro`, **not** behind `lightHero`, so it goes live on the next
  publish even if the trial is reverted. The headline's wording is otherwise Kerry's (q37).
- **Works for the planned video**: the panel sits over whatever plays behind it.
- Measured per glyph (each letter against the pixels 3-5px around it) at 360-1920, header at rest:
  headline 6.5:1 or better, paragraph 5.6:1, "human" 3.4:1 (large text, 3:1 needed); **"by Souper
  Troopers" 4.69:1 at worst (360)**, name and nav 7.5:1, icons 7.4:1. The header's 75% is the
  minimum: 70% gave "by Souper Troopers" 4.1:1, and a blur doesn't help over the even white wall.
  The panel at 42% / 6px passed only just ("human" 3.05:1). Every other page's hero and header
  unchanged and passing. Script: `.playwright-mcp/glass-final/ring-check-site.js` (local, not
  committed).
- **Tried and dropped on 10 November**: the glow behind the words (below) - Stephen found it out of
  keeping with the rest of the site; words below the photo; a light fading banner beside the words;
  a soft-focus patch; a white card overlapping the photo's foot; and the frosted header on **every**
  page, both light (with glass panels on Our Work and a product page) and dark - live's header was
  kept for the inner pages. On the home page itself: a light frosted header (52% off-white, 12px
  blur - on staging as `14c7343`), a dark frosted one, and the inner pages' dark band under a
  transparent header (0.82, held lower) before the plain 75% bar.
- **The 22 October version (replaced)**: a 30% white header, and the words made readable by a wide,
  soft text-shadow plus a blurred ink copy of the words underneath (`data-shadow`, ::before/::after);
  its code is gone (in git history before 10 November).
- **Tried and dropped the same day**: a hand-painted brush stroke behind the words (light, then ink
  with a teal outline; on the unmerged `home-brush-banner` branch); white text with an ink outline;
  a fade rising from the foot (briefly on staging); no header band (nav 1.0-1.7:1 on the white wall);
  a soft strip or ellipse behind the words (briefly on staging; it read as a dark block, and sized to
  the element's max-width it ran far past the shorter lines); and text-shadow alone (paragraph ~2:1
  over the white wall - a shadow spreads thin strokes too much to darken right beside them).

### The nav's Shop link is gone; the pill carries it (2026-09-25)
Design brief §3.3 (`d0913a6`). "Shop" was in the header three times - nav link, the Donate / Shop
pill, the cart. The nav is now **Home, Who We Are, Our Work, Get Involved, Contact** (`navLinks` in
`Layout.astro`). The pill's Shop half carries `aria-current="page"` on `/shop` and every
`/shop/...` route, shown as a 2px underline (the nav's old current-page cue); the nav link only ever
matched `/shop` exactly. The cart icon is untouched: it is state, not navigation.
- ~~**The wrap band narrowed**~~ (superseded 2026-09-25 by the 44px controls: one row from ~1,037px, 137 / 190px clearance to 1045 / 785 - see "The header's Donate / Shop control"), measured on `/about/` and `/shop/` in 2px steps: three rows (204px) now
  762-777px (was to 833); two rows (145px) 778-1019px (was to 1077); one row from **1,020px** (was
  1,078). `--hero-clearance`'s media queries follow (rounded outward to 785 / 1025). Verified at ten
  widths across both boundaries that Volunteer's breadcrumbs start 69-141px below the header, and the
  full hero contrast check passes (1,123 lines).
- ~~The Donate half has no current-page marker on `/donate`~~ (it has one since 2026-09-25) - the brief only asked for Shop, and Donate
  was never in the nav. A one-line change if wanted.

### Our Work: the CAST prototype (2026-09-13)
A proposal for the CAST infographic, built at the user's request "to see what else might work" — **not
the final design**. That brief is with Brad's designer friend (2 September minutes); Kerry asked for it
"more playful", with the feeling of the programme coming through. Everything is in `our-work.astro`.
- **A dark stage; four big letters that start each word** — a large C with "onnect" in small type on
  its baseline, and so on — so the letter and the step's heading are one thing. Each pops and fills
  in sequence in its own brand colour (red, yellow, green, then teal at Transform: warm to cool); a
  straight hand-drawn underline is drawn left to right under the row with a travelling dot. The
  roughness is the same `feTurbulence`/`feDisplacementMap` technique as `BrushRing.astro`.
  - **Screen readers get the plain word**: the letter's two layers and the small tail are
    `aria-hidden`, and a visually-hidden copy carries "Connect". Checked: each h3's accessible name is
    exactly the word.
  - **Per-letter spacing before the tail** is `--kern` on each step, in the tail's own ems so it
    scales: the A and S need a little more room (+4px at 1280), the T's crossbar needs the tail tucked
    under it (-4px).
- **The stage is white since 2026-09-25** (was ink): the site's white card and shadow, ink heading and
  tails, descriptions at muted ink (0.75). The letters keep their brand colours; the line and the dot
  are `--st-teal-dark` (the line at 0.8 opacity, the dot with a soft teal glow). The animation is
  unchanged. With it, Our Work has no dark band besides the footer.
  - **No card since 26 September (the user's call)**: the white box and shadow are gone and the
    letters sit on the page ground (`--st-bg`). The outline's fill colour moved to `--st-bg` with it
    (see the outline note below - it must match what's behind). Checked at 1280 and 390, no sideways
    scroll.
  - ⚠ **The yellow A is low-contrast on white** (~1.9:1, under the 3:1 floor for graphics). Accepted
    knowingly: it is decorative - the word is read from its tail ("ssess") and the visually-hidden
    "Assess". Noted in `docs/design-brief-2026-09-24.md` §6 for Brad's designer. Don't "fix" it by
    darkening the brand yellow without asking.
  - Checked at 1280 and 390 (the line runs down the left margin there): no sideways scroll.
- ⚠ **The outline is a 4px stroke painted under a fill in the stage colour** (`paint-order: stroke fill`; white since the stage went white), not a bare
  2px stroke on transparent text (fixed 2026-09-25). The system font builds the A from overlapping
  shapes, and a bare stroke outlined each one, so the unfilled A showed seams at its apex and
  crossbar. The fill covers the inner half of the stroke and every inner seam. The outline's `color` must match
  the stage background.
- ⚠ **The line runs under the letters, never through them.** Straight through their middles it showed
  through the letters' counters (the C's gap, the A's triangle) and read as a strike-through. The path
  is computed at runtime from where the letters actually are, so one script serves the row and the
  phone stack; a `ResizeObserver` rebuilds it.
- ⚠ **The dot moves by a CSS transition sharing the line's trigger, duration and timing** — not SVG
  `<animateMotion>`, which runs on its own timer: it trailed the line's leading end by ~50px in WebKit
  (0 in Chromium, which is why a Chromium-only check missed it). Measured 0px in both engines after.
- Reduced motion and no-JS get the finished state. The old `.cast-journey` styles in `Layout.astro`
  are unused while this is in place; delete them if it is kept.
- **Tried and dropped the same day**, so they aren't rebuilt blind: a teal ramp for the letters (deep
  to light), titles under the letters, a climbing staircase (still there as `--rise`, set to 0), hops and wobbles in the line, outline rings round each letter (then four
  distinct hand-drawn flash rings), and paint splashes behind the letters (fading fully, then faintly
  persistent).
- ~~**Found nearby, not fixed:** `.impact-stats` in the impact band overflows the page by ~30px at
  901–1100px, on the committed version too.~~ **Fixed 2026-09-25**: the figures are
  `clamp(2rem, 3vw, 3.5rem)` (was 5vw), because "Workshops" at 5vw was ~267px in a 216px column. It
  now fits its column at every width from 390 to 1440.

### Our Work: the Humanity Hub services as photo cards (2026-09-13) — placeholders, not settled
The user is **not fully sure about this yet**; it was committed so it isn't lost. Seven identical cards,
each a full-bleed photo under a dark tint with the title and description in white.
- **2026-09-24: three are now Souper Troopers' own** (from `Content/Our Work/` on the Drive): Essential
  needs (donated clothes, no people), Recovery support (a yoga session, face not visible) and Social
  enterprises (Kerry and a colleague at the stall - staff, not participants). ⚠ **Chosen so no
  participant can be identified**: a face beside "Recovery support" or "Housing assistance" says
  something about that person on a permanent, searchable page, and q19's consent answer covers names,
  not faces - `q33` point 5 now asks who in the Employment and Housing folders has agreed. Housing (one low-res WhatsApp photo of two identifiable people), Employment (faces),
  Documentation (both Drive images are **AI-generated**) and Souper Squad (no folder) stay stock.
  Re-measured on real pixels: worst text contrast 7.0:1 on any card at 390–1280px (the new three
  9.2–12.2:1).
- ⚠ **Contrast-script gotcha: Chrome's computed `background-image` rewrites `linear-gradient(to top,
  A 0%, B 45%, C 100%)` as the default top-to-bottom direction with the stops reversed** (C 0%, B 55%,
  A 100%). A checker that parses the computed value and still applies "to top" reads the tint upside
  down - it reported this grid failing at 3.4–3.9:1 when it passes at 7:1+. Map stops as top-to-bottom
  after reading the computed value.
- **The other photos are stock placeholders**, CC0 from Wikimedia Commons — sources, licences and authors in
  `src/assets/images/services/SOURCES.md`. Chosen to show the *service*, never a person in hardship,
  and marked decorative (`alt=""`) so nobody is presented as a Souper Troopers participant. **Replace
  them when the shoot delivers real ones**; the client has said more images are coming.
- ⚠ **Sourcing was harder than it should be.** Unsplash's site sits behind a bot challenge
  (`/.within.website`, 401) — not something to work around — and its search API now needs a key;
  Openverse search was down (504s). Commons worked, but only the files copied there from Unsplash or
  Pixabay are stock-quality. With a free Unsplash or Pexels API key, sourcing is a script.
- **Same size, bottom row centred, with no wrapper**: an 8-column grid, every card spanning two, and
  the fifth starting one column in, so the last three sit centred; `grid-auto-rows: 1fr` makes every
  row as tall as the tallest card (Souper Squad has the most words). Two per row below 1024px (a
  4-column grid, the seventh card offset); one per row below 561px.
- **Contrast is measured against the real photo pixels**, per card, under every line of text: worst
  6.5:1 (Souper Squad at 1280), most 9–14:1. Change the tint and re-run that check.
- ⚠ **When measuring, wait for the lazy images to decode.** A first run screenshotted cards at 820px
  before their photos loaded and read the dark card behind them.
- The old `.service-list` / `.service-row` styles in `Layout.astro` are unused while this is in place;
  deliberately left, so reverting to the list is one file.

## Repo layout
- `docs/` — planning docs: site structure & visitor journeys, client-facing proposal, design-inspiration notes.
- `scripts/` — dev-environment guards run by `npm run dev` (see "Development" above).
- `src/` — the actual Astro/Svelte site.
- ~~`wireframes/`~~ — early static HTML mockups, **deleted 2026-08-13**. They were untouched since the initial commit, superseded by every page they covered, and still carried the pre-brand green palette, so opening one would have misled rather than informed. Recoverable from commit `7d20495` if ever wanted.
- Media assets (photos, videos, logos, brand PDFs, product one-pagers) live in a sibling directory, `../souper-troopers-media/`, not in this repo.
  - **Since 2 October `../souper-troopers-media` is a symlink to the live Google Drive folder**:
    `~/Library/CloudStorage/GoogleDrive-stephensimonpaul@gmail.com/My Drive/Website` - Shan's shared
    Website folder, added to My Drive as a shortcut and synced by Google Drive for desktop (streaming,
    that folder only, so files download when first read - ~4s for the first open). No more
    re-downloading: what Shan adds appears there. The last manual copy is kept beside it as
    `../souper-troopers-media-snapshot-2026-10-02` (identical apart from `Press/PRESS.docx`, which the
    Drive holds as a Google Doc). ⚠ The rest of that Drive is the user's personal files - read only
    inside `Website`. Paths written below as `Content/Images/...` predate Shan's September reorganisation.
  - **The live old site is an asset source, and was overlooked.** `soupertroopers.org/about-us/#where-we-do-it` has always carried a **street-facing exterior shot of the Hub** — the corner of 66 Newmarket Street with the number painted a metre high on the wall and Table Mountain behind. It was recorded here and on `/google-listing` as *not existing* on the strength of it being absent from `../souper-troopers-media/`, which was the wrong place to look. Found 2026-08-15 by the user. **Check the live old site before recording that an asset doesn't exist.**
    - **WordPress keeps the full original behind the size suffix.** The page serves `where-we-do-it--1024x683.jpg`; dropping the suffix gives `where-we-do-it-.jpg` at **7079×4719** (5.8MB), and `-scaled.jpg` gives 2560px. Worth trying against any other image still on the old site — it is the difference between a web crop and a camera file.
    - Original archived to `Content/Images/Building/humanity-hub-exterior-original.jpg`; a 2400px copy is `src/assets/images/humanity-hub-exterior.jpg` and is on the Contact page. **The `<Image>` there sets `width` as well as `widths`** — without it Astro points the plain `src` at the full 2400px file as the srcset fallback, 272KB for a 340px card.
    - Incidentally corroborates the postal code: the old page reads "66 Newmarket street, Woodstock 7925", independently of Shan's answer.
  - **Replaced wholesale from the Drive on 2026-09-24** (the user downloaded `Website/` and swapped the
    folder). **The layout changed** — Shan reorganised `Content/` by site page on 14–18 September:
    `Content/{Home, Our Work/<service>, Who we are/The Humanity Hub, Get involved/{Individuals,
    Companies}, Shop/{Dolls/<variation>, Coffee, Bracelets}, Extra/{Images, Videos}}`. Older paths in
    these notes (`Content/Images/...`, `Content/Videos/...`) now live under `Content/Shop/` and
    `Content/Extra/`.
    - `Shop/Dolls/` holds **44 new studio shots, one folder per variation** (Female, Male, General,
      Angel, Elf, Literary, Brooch, Magnet, Key rings; gift-tag originals under `Dolls/Tags`) — the
      material for per-variation carousels. A few files sit in two folders (`8.png`: Magnet and
      Female; `6.png`: General and Female) — ask Shan which is right. No Madiba: a one-off custom doll.
    - `Our Work/<service>/` are real photos for the service cards, but ⚠ `Documentation/` includes two
      **AI-generated images** (one named "ChatGPT Image…") — never present those as real, and confirm
      consent before showing participants' faces (q19 covered names only).
    - `Home/0916.mp4` (48 MB, 38s, 1080p HEVC, with sound) is **not a hero clip**: it is Odette's
      success-story video — a captioned talking head with b-roll, likely Shan's edit. It belongs in
      `successStory.video` for "Odette Sue Oliver" (the first featured story). `q32` asks for it on
      YouTube as unlisted, plus Odette's consent; paste the link into the Studio once it arrives. Don't
      self-host it: too heavy, and HEVC won't play in Firefox or on most Android/Windows Chrome.
    - ⚠ **Lost in the swap: `Content/Images/Building/humanity-hub-exterior-original.jpg`** (7079px),
      which we had added ourselves and was never on the Drive. The 2400px copy in `src/assets/images/`
      is intact and is what the site uses; the old site's source URL returned 500 on 2026-09-24.
    - **We now have Drive access** through the claude.ai Google Drive connector (folder owned by
      soupertroopers1818@gmail.com, shared to StephenSimonPaul@gmail.com), so the "no Drive access"
      line below is history.
  - **Refreshed from the client's Google Drive 2026-08-15**, adding `Content/Images/Products/` (49 real product originals, 3,000–4,000px — against the ≤600px WooCommerce scrapes we'd been using), `Press/PRESS.docx`, `Profile pages/`, and `Shmiley/`. **We have no Drive access ourselves**; it arrives only when the user copies it across, so treat the folder as a snapshot with a date, not a live mirror.
  - **What the 49 product photos actually are**, since the filenames say nothing: `DSC_7479`–`DSC_7514` are ~35 individual worry dolls, one design each, studio-shot on a white sweep and **unwatermarked**. `DSC_7515`–`7517` are a beaded bracelet reading "Souper Trooper / Dignity / Love / Respect" — **a product that does not exist in the shop at all**; raised on the RFC page. `DSC_7518`, `7520`, `7521`, `7522`, `7524` are the five India Harris gift tags individually and `DSC_7519` is their pack card; `DSC_7526`–`7528` are the three Hans Moolman designs and `DSC_7525` is theirs. **That 5-and-3 split is what identifies the two packs** — the cards are captioned and signed ("Indi", "Moolman"), and the counts match "pack of 5" and "pack of 3" exactly. The `photo-output_*` files are Troopers Coffee and are **watermarked**, unlike the DSC series.
  - **The 35 doll photos cannot be assigned without the client.** The shop sells nine *kinds* of doll (Angel, Elf, Madiba, Keyring, Brooch, Magnet, Literary, Female, Male) while the photos are individual designs; nothing in the file or the frame says which kind a given doll is. Asked on the RFC page — don't guess, a wrong guess puts the wrong picture on a product page.
  - **Cropping recipe for this shoot** (used for the two gift tags, in `scratchpad`, not committed): the backdrop sits at ~237 grey and the cards are white, so **neither a light nor a dark threshold isolates the product** — and edge detection catches sensor noise across the whole sweep. What works is finding the *printed ink* (`< 150` on an 8× downscale), then padding out ~55% to take in the card it's printed on, and cropping square around that. The site requests `width(900).height(900).fit("crop")`, so an uncropped 4:5 original would be centre-cropped with the product sitting low in frame — **pre-crop to square before uploading** rather than relying on a hotspot nobody will set.

## Development
**`npm run build` typechecks first (added 2026-08-11):** the script is `astro check && astro build`, with `@astrojs/check` + `typescript` as devDependencies and a standalone `npm run check`. Before this, `astro build` did no typechecking at all, so the build went green while the editor showed errors. It immediately found a real one: `src/lib/sanity.ts` imported `SanityImageSource` from `@sanity/image-url/lib/types/types`, a v1 path that doesn't exist in v2 (whose `exports` map blocks subpaths entirely) — the type had silently been `any`, leaving every image-URL call unchecked. **`tsconfig.json` excludes `studio` entirely, and must stay that way.** `studio/` is a separate package with its own `package.json` and `tsconfig.json`; Netlify only installs the root dependencies, so on CI the Studio's imports (`sanity`, `@sanity/vision`) resolve to nothing. Excluding only `studio/dist` looked fine locally — `studio/node_modules` exists on a dev machine — and **broke the production deploy with 45 errors**, on 2026-08-11. A green local build cannot catch this by construction; to reproduce CI, `mv studio/node_modules` aside and build. Typecheck the Studio from inside `studio/` if it ever needs it. Verified the gate actually blocks: a deliberate type error aborts before `dist/` is written.

**The exact mirror of that, found 2026-08-12 — the two packages break each other in both directions.** The `Deploy Sanity Studio` workflow failed on its first real run with `Tsconfig not found astro/tsconfigs/strict`. `sanity build` runs Vite, and its rolldown resolver scans up out of `studio/` and reads the **repo-root `tsconfig.json`**, which opens `"extends": "astro/tsconfigs/strict"` — and `astro` lives in the *root* `node_modules`, which that workflow didn't install. Fixed by adding a root `npm ci` to the workflow purely so that one `extends` resolves; nothing there builds the site. **Reproduce with `mv node_modules/astro` aside, then `npx sanity build` from `studio/`** — it cannot fail on a dev machine otherwise, since both installs always exist. Tried and rejected: removing `exclude: ["node_modules"]` from `studio/tsconfig.json` (the resolver finds the root config regardless of include/exclude — tested). The remaining alternative is hiding the root tsconfig for the duration of the build, which works but reads as sabotage in review. **Rule of thumb: any CI job that builds one of the two packages needs the other's dependencies too, for reasons that never show up locally.**

**Test a workflow change without merging it to `main`: `gh workflow run "<name>" --ref dev`.** `workflow_dispatch` runs the workflow definition *from the ref you name*, so this executes `dev`'s version. GitHub's default-branch rule (documented above for the backup workflow) only governs whether a workflow is *dispatchable at all* — once the file exists on `main`, other branches' versions can be run freely. This is what verified the tsconfig fix above: dispatched on `dev`, passed in 1m31s, `Success! Studio deployed to https://souper-troopers.sanity.studio/`. **It touches GitHub Actions only — no Netlify build, no production deploy, no credits** — which matters whenever the Netlify allowance is exhausted, since merging to `main` is otherwise the only way to exercise a workflow. Needs the `Memeplexx` account (see the auth note above). Minor outstanding: `actions/checkout@v4` and `actions/setup-node@v4` still target Node 20 and now warn on every run; bump to v5 when convenient.

**`npm run dev` (repo root) starts all three dev processes together** via `concurrently`, labeled/color-coded in one output stream — Ctrl+C stops all three: the Astro site (:4321), the Sanity Studio (:3333), and a `netlify dev` proxy (:8888) that serves the local `netlify/functions/` (`create-payfast-payment`, `payfast-itn`) on top of the Astro site. Plus a fourth, short-lived `check` process — see the stale-server guard below.

**A running dev server is not necessarily a working one — two scripts now guard this (added 2026-08-13, after it cost a full session).** Symptom: every local image missing site-wide, while Sanity CDN images kept working and every page rendered fine. Cause: an `astro dev` that couldn't resolve `sharp` at startup. Node caches a failed `require` for the life of the process, so `/_image` returned 500 forever without ever retrying — and that process had been up three and a half days. What hid it was port drift: **`astro dev` does not fail when :4321 is taken, it quietly takes :4322**, so a *healthy* second server was running on a port nobody was watching while `netlify dev` (pinned to `--target-port 4321`) kept proxying :8888 to the broken original. Everything reported success.
- **`scripts/free-dev-ports.mjs`** runs as `predev`, so every `npm run dev` starts from known-good processes. It frees :4321/:3333/:8888, but **only from processes whose argv contains this project's path** — anything else and it *stops the whole run* rather than continuing, since silently leaving a foreign process on :4321 just recreates the drift. Consequence worth knowing: a second `npm run dev` in another terminal replaces the first one's servers instead of racing onto shifted ports. Astro's own lock file (`.astro/dev.json`, `astro dev --force`) does not cover this — it tracks only its own server, and the stale one here was untracked, so `--force` would have skipped it and drifted again.
- **`scripts/check-dev-assets.mjs`** runs as the `check` pane (or on demand via `npm run dev:check`) and fetches a real `/_image` asset **through :8888, not :4321** — the proxy hop is itself a place this breaks, so testing Astro directly would pass while the URL you actually browse stayed broken. One line on success; on failure it prints Astro's own error plus the remedy. Both paths were verified by reproducing the real fault (`mv node_modules/sharp` aside), not just by reasoning about them.
- **`sharp` is only an *optional* dependency of `astro`, so it is now a declared one of ours too** (`dependencies`, not dev — the production build needs it; it dedupes against Astro's copy rather than adding a second). Optional installs can be skipped silently — platform mismatch, flaky network, `--no-optional` — and that is exactly what this failure mode looks like; declaring it turns a skipped install into a loud `npm install` failure instead of a runtime mystery days later. Only Astro's `/_image` endpoint needs it, which is why local `src/assets/images/*` break while Sanity CDN URLs keep working: **that split is the diagnostic tell.**

**Browse the site at `http://localhost:8888`, not `:4321`, during local dev.** `:4321` is the raw Astro server — it has no idea `netlify/functions/` exists, so anything that calls `/.netlify/functions/*` (e.g. the Shop checkout) 404s there. `:8888` is `netlify dev`'s proxy: same site, same content, but with working functions layered on top. (Previously these were two separate scripts, `dev` and `dev:functions` — merged 2026-08-09 after this split caused real confusion: browsing the default `npm run dev` port and hitting a function-not-found error on Shop checkout. No real downside to merging — `netlify dev` here reads secrets from the local `.env`, not a linked Netlify account, so it doesn't add any auth requirement.)

**Gotcha (why the `dev` script is built the way it is)**: `netlify dev`'s normal framework auto-detection is not usable in this project — running it plain hits an interactive "Multiple possible dev commands found" prompt (Astro vs. Svelte both resolve to `npm run dev`), which hangs forever in a non-interactive/agent session. Passing `--command "npx astro dev"` directly doesn't work either — Astro's dev server daemonizes itself immediately (prints "Dev server running" and returns control), which `netlify dev` misreads as the framework process crashing, so it shuts itself down right after starting. The fix baked into `package.json`: `netlify dev` is given a no-op long-running placeholder command (`--command "tail -f /dev/null"`) alongside `--target-port 4321` — it just needs to see port 4321 already answering (which `concurrently` starts in parallel) and proxies to it; what its own supervised "command" does doesn't matter as long as it doesn't exit.

Reads `.env` automatically for local secrets (`PAYFAST_MERCHANT_ID` etc.). `URL` is auto-injected by `netlify dev` to match its own local address, so PayFast's `return_url`/`notify_url` correctly point at `localhost:8888` during local testing without any extra config.

When starting it in the background (e.g. so an agent session isn't blocked on it), run the underlying processes directly rather than through the unified `npm run dev` — `astro dev --background` for Astro (managed with `astro dev stop`, `astro dev status`, `astro dev logs`), `sanity dev --port 3333` from `studio/` for the Studio (backgrounded via `nohup ... &`, stopped via `pkill -f "sanity dev"` — no background-mode flag of its own), and `netlify dev --command 'tail -f /dev/null' --target-port 4321 --no-open` for functions (same `pkill -f "netlify dev"` pattern) once Astro is confirmed up.

## Documentation
Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:
- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## The 10 November 2026 review, and what was built the same day
Minutes are not in the repo (Stephen took notes in the project thread); the transcript is one level
up as `..._otter_ai_transcript.txt` and **overwrote the 30 September one**. The building's ownership
is confidential - keep it out of this repo.
- **Double Up for Humanity** (BackaBuddy campaign, every rand matched up to R1m, 23-27 November;
  packs to supporters from 16 November). Page `/double-up/` (`src/pages/double-up.astro`), switches in
  `src/lib/double-up.ts` (`pageLive`, `bannerLive`, `backabuddyUrl`, `raised`). No menu item; reached
  from the red band (`HubAppeal.astro`, now a yellow x2 sticker, faint falling black 2s, a bouncing
  highlighted "doubled") on Home, Donate and Get Involved, and from `/doubleup` and
  `/doubleupforhumanity` (302s in `public/_redirects`). **Taken off Get Involved on 11 November**
  (Stephen), and off Donate the same day, so it is on Home only. Hidden from Google and the sitemap until
  `pageLive`; the band shows on staging and locally always, on the live site only with `bannerLive`.
  Playful layout: yellow hero, two tilted photos already on the site, a R100 x2 = R200 sum. All
  wording is placeholder until Kerry/Shan confirm (status page `q55`, `q56`).
  - **BackaBuddy has no embed** (checked 10 November: no widget, no embed route). Their pages send no
    X-Frame-Options, so an iframe would load, but it's unsupported - don't. Their API is undocumented.
    The logo in `public/logos/backabuddy.svg` is theirs, from their site - their OK is asked in `q55`.
- **Homepage video trial** (`src/components/HeroVideo.astro`, slot `bg` of PhotoHero): `?video=file`
  (our MP4s in `public/video/`, 1080p at 2Mbps and 720p at 1.2Mbps for connections under 4Mbps),
  `?video=youtube` (the same footage via the IFrame API), `?video=off`. Defaults to the file on
  staging/local and **to the photo on the live site**, so the trial can't go live by accident. Test
  footage is 0:08-0:32 of the Capital International film (public on their YouTube). A first-frame
  poster covers the start. Measured: own file starts <0.1s (1s on 1.6Mbps), YouTube 2.7-7s (13s
  slow) and pulls 8-21MB. Plays on phones too since 10 November (Stephen), with the 720p file (~3.7MB). Netlify bandwidth is 20 credits/GB,
  so ~1 credit per 8 plays. Advice to Shan: a silent 15-20s loop plus Kerry's interview on YouTube.
- **Newsletter corner card** (`src/components/NewsletterNudge.astro`, in `Layout.astro`): a little
  CSS-drawn newspaper bottom-right that opens into a glass card (55% white - the most see-through
  that keeps its text at 5:1 over the dark partners band) on hover or focus; a slim bar on phones.
  Shows at two-thirds of a page or on the second page, never on Donate, shop, Contact, Double Up or
  internal pages; close = 30 days, subscribe = a year (localStorage). `?nudge=1` forces it. Same
  Mailchimp form as the footer, which stays. The cover is a placeholder until Shan sends one (`q13`).
- **Header and cards**: the header Shop button and the logo have a hairline lilac outline (50%)
  that fades as the header turns solid; on the home hero the header is 60% frosted ink with a white
  "by Souper Troopers"; cards lost their grey hairline and have a firmer two-layer shadow.
- **The yellow "Staging" pill is gone** (Stephen); staging still sets noindex and labels forms.
- **Status page: Important / Parked** (`important`, `parked` on `Question`). Blocks top to bottom:
  Important now (tinted, badge), the four groups' ordinary open questions, then Parked and Resolved
  folded. Every block is a `<details>`; a `#ask-` link opens its block. Visible numbers are positional
  and reshuffled - refer to questions by title. 10 November: q55-q57 added, 9 closed (q2, q4, q26,
  q28, q34, q43, q46, q48, q53), 13 parked.
- ⚠ **Publishing**: the status page Kerry reads is the live one, so these status-page changes only
  reach her when `dev` is published - and `dev` also carries the home banner trial that still needs
  Kerry's and Adrian's sign-off.

## The holiday closure strip (4 December 2026)
Shan asked for a notice that the Hub is closed 11 December - 4 January (Kerry: back on the 4th).
Built as a slim Hub-purple strip, not a pop-up, with Shan's approved wording. **Everything to change
is in `src/lib/closure-notice.ts`** (`enabled`, `message`, `showFrom`, `hideFrom`, SA time).
- Fixed at the top (`z-index: 99`); `html.closure-notice-on` sets `--notice-h` (40px from 761px,
  52px below), pads the body by it and moves the header down by it, so hero and header maths keyed
  to the top still hold. The status page's sticky contents bar adds `--notice-h` too.
- An inline `<head>` script decides before paint (dates, and the `closure-notice-dismissed:<date>`
  localStorage key) and re-applies on `astro:after-swap`, since the router replaces `<html>`'s
  attributes. The x is one delegated `document` listener. Hides itself on 4 January without a
  deploy; a build after `hideFrom` leaves it out. Reuse it for the next closure by changing the dates.
