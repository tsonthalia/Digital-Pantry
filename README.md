# Digital Pantry

Mobile-first PWA for tracking what is in your **pantry, fridge, and freezer**, with dynamic expiration recalculation when items are opened, frozen, or thawed, Gemini camera receipt scanning, and product-level shelf-life memory.

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser, or bind to your local Wi-Fi network for phone testing:

```bash
npm run dev -- --hostname 0.0.0.0
```

## Environment Variables

Copy `.env.example` to `.env.local`:

```bash
# Required for live receipt scanning (free key: https://aistudio.google.com/apikey)
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-3.5-flash-lite

# Optional locally (falls back to SQLite at data/pantry.db when omitted).
# Required for cloud persistence on Vercel:
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_or_secret_key

# Optional locally; set in production to require a password on first visit:
PANTRY_ACCESS_PASSWORD=choose_a_strong_password
```

## Deploy to Vercel + Supabase (Free Tier)

### 1. Create Your Supabase Database (~2 min)
1. Create a free project at [supabase.com](https://supabase.com).
2. In the Supabase dashboard, open **SQL Editor → New Query**.
3. Paste the contents of [`supabase/schema.sql`](./supabase/schema.sql) and click **Run**.
   - This creates `products`, `inventory_items`, and `receipt_scans` with Row Level Security enabled (blocking direct public access so only your Next.js server can talk to it).
4. Go to **Project Settings → API** and copy:
   - **Project URL** (`SUPABASE_URL`)
   - **Service Role / Secret key** (`SUPABASE_SERVICE_ROLE_KEY`)

### 2. Push to GitHub & Deploy on Vercel (~2 min)
1. Push this folder to a **private GitHub repository**.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. In Vercel **Environment Variables**, add:
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `PANTRY_ACCESS_PASSWORD` (the password you'll enter once on your phone)
4. Click **Deploy**.

### 3. Add to Your Phone's Home Screen
1. Open your Vercel `https://...vercel.app` URL in Safari (iOS) or Chrome (Android).
2. Enter your `PANTRY_ACCESS_PASSWORD` once (stays unlocked for 90 days via signed HttpOnly cookie).
3. Tap **Share → Add to Home Screen** (iOS) or **⋮ → Install App** (Android).

### Carrying Over Local Data
If you already added or scanned items locally in SQLite:
1. Locally, open **Product Memory → Export JSON**.
2. On your deployed Vercel app, open **Product Memory → Import JSON** and select that file.

## In-App Feedback → GitHub Issues

Signed-in users see a floating **Feedback** pill that opens a bottom sheet to report bugs, feature ideas, or UX polish with auto-captured page/app state and an optional screenshot.

1. Create a **Fine-grained Personal Access Token** in GitHub (**Settings → Developer settings → Personal access tokens → Fine-grained tokens**):
   - **Repository access**: Only select this repository.
   - **Repository permissions**: `Issues` → **Read and write**.
2. Set environment variables (in `.env.local` and/or Vercel):
   - `GITHUB_TOKEN` — your fine-grained PAT
   - `GITHUB_REPO` — `owner/repo` (auto-detected on Vercel from `VERCEL_GIT_REPO_OWNER`/`VERCEL_GIT_REPO_SLUG`)
   - `GITHUB_FEEDBACK_LABELS` *(optional)* — extra comma-separated labels (in addition to `feedback` + category label)
3. **Screenshots**: In cloud mode (Supabase configured), attached screenshots are automatically uploaded to a `feedback-screenshots` bucket in Supabase Storage and embedded in the GitHub issue. In local SQLite mode, optionally set `GITHUB_FEEDBACK_ASSETS_BRANCH` (and grant `Contents: Read and write` to the token) if you want local screenshot uploads.

## Commands

- `npm run dev` — Start local dev server
- `npm test` — Run shelf-life, repository, backup, and auth unit tests
- `npm run typecheck` — TypeScript check
- `npm run build` — Production build
### Automatically open Codex PRs for website feedback

The [feedback workflow](.github/workflows/feedback-codex.yml) starts when the website creates a GitHub issue, including when the issue is created without the `feedback` label. It checks that the issue author is the repository owner by default. If the website's GitHub token belongs to another account, set the repository Actions variable `FEEDBACK_ISSUE_AUTHOR` to that account's GitHub login and grant that account write access for the Codex Action.

1. Under **Settings → Secrets and variables → Actions**, add `OPENAI_API_KEY` from an OpenAI API project with billing enabled.
2. Add `FEEDBACK_PUBLISH_TOKEN`. Use a fine-grained GitHub token scoped to Digital Pantry with **Contents** and **Pull requests** read/write and **Issues** read. This is separate from the website's issue-creation token.
3. Land the workflows on the default branch and submit a small website suggestion. Under **Actions → Implement website feedback with Codex**, the run summary links to the draft PR. Use **Run workflow** with an issue number to retry an open issue. The workflow skips issues that already have a PR.

Each draft runs the [project checks](.github/workflows/checks.yml). Merging is manual. If GitHub is connected to Vercel, the PR branch can get a preview deployment and merging to the configured Production Branch deploys the app. If Vercel rejects the automated commit author, set `FEEDBACK_COMMIT_EMAIL` to a GitHub commit email associated with an account that has Vercel project access. Use a separate Supabase project or branch for Vercel Preview environment variables.

Supabase changes can be proposed as versioned SQL under `supabase/migrations`. This repo does not apply those migrations on GitHub merges. Set up and verify migration history against the existing database before adding a migration deployment job. Test migrations on staging before coordinating them with the Vercel production release.

The hosted Codex runner has its own configuration. Gemini's Vercel and Supabase connections do not carry over. For hosted runs, use project-scoped Vercel deployment diagnostics and a read-only Supabase development project connection if live context is needed. Production deployments and migrations use their own credentials outside the coding job.
