# Expenses tracker

A simple personal tool for Liraz to log expenses on the go and see monthly
spend broken down by category ("bucket"). Part of her PM git portfolio.

## Status
v1 built, deployed, and in real use. Live on Vercel (connected to GitHub repo
https://github.com/LirazAxelrad100/expenses, auto-deploys on push). Added to Liraz's iPhone
home screen as a full-screen web app.

## What's done
- Add-expense form: amount, bucket (dropdown, no default selection — must actively choose),
  item (optional), where (optional), notes (optional)
- "This purchase covers more than one bucket" checkbox: reveals a "+ Add another bucket" button
  that appends extra amount+bucket rows below the main one (each becomes its own expense row,
  sharing the same item/place/notes). Unchecked, the form is untouched — this was a deliberate
  redesign after the first version replaced/hid the main fields, which confused Liraz
- Buckets are editable in-app (add/rename/delete) — not hardcoded, since Liraz expected to change
  them often
- Running monthly total, always visible, updates live
- This-month breakdown by bucket
- "This month's expenses" list (was "Recent expenses") — scoped to the current month rather than
  an all-time last-10, so editing/deleting works on anything logged this month. Shows 10 by
  default with a "Show N more" / "Show less" toggle (no reload) since a full month can run long.
  Tapping "edit" loads the entry into the form to correct mistakes; a 🗑
  button next to it deletes the row after a confirm() prompt (added once Liraz hit a real case:
  an accidental duplicate from re-submitting instead of updating, with no way to remove it).
  Each row always shows its
  bucket name as a subtitle, even when no item was typed and the bucket name is also the bold
  title — previously the subtitle was hidden in that case to avoid repeating the bucket name, but
  that made same-bucket entries look inconsistent at a glance (e.g. three "Super" expenses each
  looked different depending on whether an item was filled in), so it's shown redundantly now for
  easy scanning
- Date field on the form (`expense_date` column), defaults to today, editable — lets Liraz log
  an expense for a day other than today. Monthly total/breakdown and "recent" ordering are based
  on this date, not on when the row was created, so a backdated entry lands in the right month
- Backend: Supabase (Postgres + auto REST API), tables `buckets` and `expenses`, schema in schema.sql
- No login/auth — single user, RLS policies allow public access scoped to these two tables only
- Plain HTML/CSS/JS, no build step or framework, loads Supabase client from CDN
- iOS home screen support: apple-mobile-web-app meta tags (full-screen, no Safari address bar) +
  custom apple-touch-icon.png (dark square, white € symbol, matches the app's button color).
  Same file is also linked as `rel="icon"` on both pages, so it shows as the browser tab
  favicon too — helps Liraz tell tabs apart when she has several open
- Monthly report view (`report.html` / `report.js`, linked from the main page as "View past months
  →"): read-only, no edit/delete. Month picker (auto-populated from distinct months found in the
  data) shows that month's total, breakdown by bucket, and the *full* expense list sorted
  chronologically (unlike the main page's "recent" list, which is capped at 10 and spans all
  months). Main page itself needed no changes — its "this month" total/breakdown was already
  computed live off the current month, so it already "restarts" naturally each month
- Bucket delete now works even when expenses are already logged under that bucket, and shows an
  `alert()` if a delete ever fails instead of only logging to console. Was silently blocked before
  (2026-09-03 fix) — see schema.sql migration note
- Category detail view (`category.html` / `category.js`, linked by clicking a bucket name in "This
  month by bucket"): shows every expense in that bucket (date, item, place/notes, amount) for a
  selected month, with a month picker like the report page — defaults to the current month rather
  than all-time, matching how the rest of the app is scoped. Works for "Other" (bucket_id null)
  too via `?bucket=null`.
- **Receipt scanning** (2026-09-25, `scan.js` + `api/scan-receipt.js`): "📷 Scan receipt" button on
  the main page. Liraz photographs a receipt, the photo is downscaled client-side (max 1600px,
  JPEG q0.82) and sent to a Vercel serverless function, which sends it to Claude (vision) asking
  for store, date, and one `{name, price, suggestedBucket}` per line item. Result opens a review
  screen (editable item/price/bucket per row, remove-row ×, shared date/place) before anything is
  saved — nothing is written to the database until Liraz hits "Save N items". On save, each item
  becomes its own row in the existing `expenses` table (item = line text, amount = price,
  bucket_id = whatever she picked, where = store name) — no new table needed, since a receipt line
  is just an expense with an item name. This is what finally gives per-item content inside a
  bucket like "Super" instead of just a lump sum. Tested live and working (2026-09-25).
- Report page bucket filter (2026-10-02): bucket names in "By bucket" on report.html are now
  clickable — clicking one (e.g. "General") filters "All expenses" below to just that bucket's
  items, in place (no navigation). Heading changes to the bucket name with a "Show all" to clear;
  clicking the same bucket again also clears it.
- **Rupee entry for India trip (2026-12-09)**: small €/₹ switch next to the amount field (also on
  the scan review screen). Defaults to ₹ for dates 2027-01-01 → 2027-03-23, € otherwise. `amount`
  is always stored in euros (so totals/reports/category pages are untouched); rupee entries also
  keep `original_amount`, `original_currency`, `exchange_rate` (₹ per 1 €) — rate is locked at save
  time. Rate = Liraz's own rate if set (collapsed "Rupee rate" section, saved in localStorage on
  that device), else the ECB daily rate from api.frankfurter.dev (no key). Chosen because she'll
  pay in cash, so her actual exchange rate matters more than the market rate. Main page list shows
  the ₹ amount in the row's subtitle; report/category pages show euros only. Editing a rupee entry
  keeps its original rate. Euro rows don't send the new columns, so the app still works before
  the migration is run.

## Key decisions
- **Broad buckets, not granular ones** (e.g. "Groceries" not "Vegetables"/"Snacks"/etc). Liraz
  won't itemize a full supermarket receipt — fine-grained buckets would kill adoption. Buckets
  can be split further later if she actually wants that once she has real usage data.
- **Split feature is for rare, clearly-known amounts — not routine categorization.** Liraz can't
  reliably eyeball how much of a supermarket cart was veg vs. cleaning vs. junk while at checkout,
  so splitting a whole trip into fine buckets isn't realistic. Guidance we landed on: log the
  whole trip under one broad bucket by default; only use split when you actually know a specific
  number on the spot (e.g. "the vacuum was clearly €45 of this €80"). A "subtract the junk items
  from the receipt total" workflow was proposed and rejected as still too fiddly for real use.
- **No offline support**: Liraz confirmed missing signal is rare enough not to design for.
- **Receipt scanning built in v2 (2026-09-25)**, once Liraz decided the effort/cost (a serverless
  function + a per-receipt API cost, roughly a cent or two) was worth it for real item-level
  insight into buckets like "Super". Originally parked in v1 for the same reasons. Uses a
  dedicated Anthropic API key (`RECEIPT_SCAN_API_KEY` in Vercel env vars, not shared with her other
  tools' keys) so it can be revoked independently if it's ever compromised or misbehaves.
  Reuses the existing `expenses` table rather than adding an `items` table — a receipt line is
  just another expense row with an item name, so category.html/report.html needed no changes to
  display scanned items.
- **Hosting/tooling kept consistent with her other projects**: GitHub login for Supabase account,
  Vercel for hosting (same as her other site) — fewer accounts/logins to juggle.
- **Supabase "Automatically expose new tables" left off, RLS required explicit grants**: safer
  default. schema.sql includes explicit `grant` statements for the anon/authenticated roles since
  nothing is exposed automatically.

## Things to avoid / watch out for
- Don't name a JS variable `supabase` in app.js — the Supabase CDN library already defines a
  global with that name; declaring `const supabase = ...` crashes the whole script with a
  SyntaxError. Client is named `db` instead.
- Static files are served with no cache-busting, so during local testing the browser can serve a
  stale cached app.js after edits. If changes don't seem to apply when testing, hard refresh or
  bump a `?v=` query string on the script tag.
- `preview_start` (Claude Code's dev-server tool) fails here with a sandbox `getcwd: Operation not
  permitted` error when spawning `python3 -m http.server` via .claude/launch.json, regardless of
  port or working-directory flag used. Workaround: start the static server directly via Bash with
  `dangerouslyDisableSandbox: true`, then attach the browser pane with `preview_start {url: ...}`
  pointing at that already-running server.
- The `expenses.bucket_id` foreign key needs `on delete set null` — without it Postgres blocks
  deleting a bucket that any expense still references, and the old app.js only did
  `console.error(error)` so the delete looked like it silently did nothing. Fixed in schema.sql
  and app.js now shows an `alert()` on any delete error; if this ever regresses (e.g. schema
  rebuilt from an old copy), the migration to re-run is in schema.sql's comments.
- Liraz used to have an actual bucket literally named "Other" (a real row in `buckets`, with its
  own uuid) *in addition to* the app's fallback label "Other" shown for `bucket_id is null`. They
  looked identical in the UI but were different data — a `where bucket_id is null` query wouldn't
  match expenses filed under the real "Other" bucket, and vice versa. Caused real confusion during
  a 2026-09-21 data cleanup (moving "donation"-worded expenses into the Donation bucket). Fixed by
  renaming that bucket to "General" (2026-09-21) — if a similarly-named collision ever reappears,
  check both `bucket_id is null` and the actual bucket name when debugging "why didn't this
  expense move/show up".
- The `config.js` file in the working tree locally has a stale/unregistered Supabase key (it was
  removed from git in commit ec222c1 and is now Vercel-env-injected only, but an old local copy
  lingers on disk and returns 401 "Unregistered API key"). Can't verify Supabase-dependent
  behavior via the local dev server as a result — ask Liraz to test data-dependent changes on the
  live Vercel deploy instead, or get a current key from her to overwrite the local file.
- Receipt scanning (`api/scan-receipt.js`) can't be tested locally either, same reason plus it's a
  serverless function `python3 -m http.server` doesn't run — always verify this on the live
  Vercel deploy. The prompt sent to Claude lives in that file; if items are misread or buckets are
  consistently wrong, that's the place to adjust.

## Next
- **Before 1.1.2027: run the 2026-12-09 migration from schema.sql in Supabase SQL Editor** (3 new
  columns on `expenses`) — rupee entries fail until it's run. Then test one ₹ entry on the live deploy.
- Rupee support is untested against the real database (local key is stale) — only stubbed-DB tested.
- Liraz to use receipt scanning for real for a while, see how well item/bucket suggestions hold up
  across different stores and messier receipts (crumpled, faded thermal paper, etc.) — revisit the
  prompt in api/scan-receipt.js if accuracy is a recurring problem
- Keep an eye on Anthropic API cost for the `RECEIPT_SCAN_API_KEY` key as usage grows
