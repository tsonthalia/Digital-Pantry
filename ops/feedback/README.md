# Digital Pantry feedback pilot

Run **Pantry feedback pilot** from Actions on `main`. Select one reviewed issue and leave **publish** unchecked for a dry run. The workflow reads the issue, proposes a copy edit, applies it to the current main revision, runs the existing npm tests and TypeScript check, and stops. Publication additionally requires the repository variable `PANTRY_FEEDBACK_PUBLISH=true` and the dispatch checkbox. Only the repository owner's manual dispatch is eligible. This workflow needs to be reviewed and present on the default branch before GitHub offers dispatch.

The pilot supports changes to one visible label in `src/components/InventoryCard.tsx`. A maintainer reviews the full feedback for ordinary UI scope and supplies the old label and a small list of acceptable replacements. The worker accepts only an index into that list. The model receives the title and reviewed choices as JSON. It has no tools, checkout access through the API, attachment fetcher, or publication capability. The controller constructs the one-line patch. The performance report in #9 falls outside this copy-only pilot. Authentication, security, data, build, workflow and deployment changes require manual handling.

## Repository settings after review

Use a dedicated, budget-limited OpenAI project API key for the Actions secret `PANTRY_CODEX_API_KEY`. Optionally set `PANTRY_CODEX_MODEL` to a Responses-compatible Codex model available to that project. No subscription login or Dot runtime is involved. GitHub issues a fresh per-job installation token. Gate and validation use read permissions; inference checkout uses contents read with persistence disabled. Only the publishing job gets contents and pull-request write access. It reconstructs the validated bytes using the approved choice, compares their digest and creates a fresh ref and draft through the Git data API. It never runs the patch. The repository or organization must allow GitHub Actions to create pull requests before publication.

Set `PANTRY_FEEDBACK_APPROVAL` to one JSON object like this (illustrative values):

```json
{"issue":123,"cutoff":"2026-12-07T00:00:00Z","issue_digest":"<digest of reviewed issue>","old_label":"Open","approved_replacements":["Mark opened","Mark as opened"]}
```

After reviewing the issue, compute its revision digest using the same JSON encoding as the worker. Substitute the reviewed number for 123.

```sh
gh api repos/tsonthalia/Digital-Pantry/issues/123 | python3 -c 'import sys,json,hashlib; i=json.load(sys.stdin); print(hashlib.sha256(json.dumps([i[k] for k in ("id","title","body","updated_at")],ensure_ascii=False).encode()).hexdigest())'
```

For future issue-opened runs set `PANTRY_FEEDBACK_AUTO=true` only after review. Both switches default off. To opt in one planned submission before it opens, reserve its expected issue number in the approval object and replace `issue_digest` with `planned_content_digest`, the SHA-256 of Python's `json.dumps([title, body], ensure_ascii=False).encode()` for the exact pre-reviewed title and body. If another issue takes the number, metadata changes, or the submission differs, the worker stops. For ordinary reports reviewed after submission, use manual dispatch with the revision digest. Both modes verify the open issue, owner numeric ID, owner association, cutoff and feedback label. Clear the approval or switch off publication to suspend subsequent publishing jobs. Cancel an already-running job separately.

## Conflicts and recovery

Each invocation starts at the current main commit. Validation checks out main again and uses a full-index Git patch with a three-way apply from the original base. It accepts a clean result only when it equals the authorized one-line transformation of the new base, then runs `npm ci --ignore-scripts`, `npm test` and `npm run typecheck`. A conflict reports the affected file in the failed step. If main advances again after validation, rerun the workflow to validate against the new commit. GitHub cannot atomically compare the base ref and create a PR. The publisher checks main directly before creating the ref and PR and verifies the returned draft, base and head.

Actions serializes runs per issue. The worker searches open and closed PRs for the canonical branch and never updates an existing branch. If ref creation succeeded but PR creation failed, check the named branch and the run record; a maintainer can inspect the exact commit and open a draft manually. An existing draft shows merge conflicts in GitHub as main advances. Resolve reviewed branches manually. Jobs have finite timeouts, and a failed run requires a deliberate rerun.

## Local verification

From the repository root, run `python3 ops/feedback/test_worker.py -v` (Python 3.11+ and Git). It exercises the staged CLI with mocked GitHub, Codex and npm, and real Git branches and merges. Run the application suite independently with Node 24, `npm ci --ignore-scripts`, `npm test` and `npm run typecheck`. Each workflow step invokes the same `python3 ops/feedback/worker.py STAGE` entry point. The workflow defines the environment variables and output handoffs for each stage.
