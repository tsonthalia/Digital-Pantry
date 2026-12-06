import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildGitHubIssueBody,
  createGitHubIssue,
  deriveIssueTitle,
  getConfiguredGitHubRepo,
  getLabelsForCategory,
  isGitHubFeedbackConfigured,
  isScreenshotUploadConfigured,
  parseGitHubRepo,
  sanitizePageContext,
  validateScreenshotFile,
} from "../feedback.ts";

describe("feedback GitHub issue helpers", () => {
  it("parses GitHub repository references cleanly", () => {
    assert.deepEqual(parseGitHubRepo("acme/digital-pantry"), {
      owner: "acme",
      repo: "digital-pantry",
    });
    assert.deepEqual(parseGitHubRepo("https://github.com/acme/digital-pantry.git"), {
      owner: "acme",
      repo: "digital-pantry",
    });
    assert.equal(parseGitHubRepo("not-a-valid-repo"), null);
    assert.equal(parseGitHubRepo("acme/repo/extra"), null);
    assert.equal(parseGitHubRepo("acme/bad repo"), null);
  });

  it("falls back to Vercel git environment variables when GITHUB_REPO is unset", () => {
    const repo = getConfiguredGitHubRepo({
      VERCEL_GIT_REPO_OWNER: "tushar",
      VERCEL_GIT_REPO_SLUG: "digital-pantry",
    });
    assert.deepEqual(repo, { owner: "tushar", repo: "digital-pantry" });

    assert.equal(
      isGitHubFeedbackConfigured({
        GITHUB_TOKEN: "github_pat_123",
        VERCEL_GIT_REPO_OWNER: "tushar",
        VERCEL_GIT_REPO_SLUG: "digital-pantry",
      }),
      true
    );
    assert.equal(isGitHubFeedbackConfigured({ GITHUB_TOKEN: "github_pat_123" }), false);
  });

  it("detects screenshot upload availability across Supabase and GitHub assets branch", () => {
    assert.equal(isScreenshotUploadConfigured({}), false);
    assert.equal(
      isScreenshotUploadConfigured({
        SUPABASE_URL: "https://abc.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "sb_secret_123",
      }),
      true
    );
    assert.equal(
      isScreenshotUploadConfigured({
        GITHUB_TOKEN: "pat_123",
        GITHUB_REPO: "acme/pantry",
        GITHUB_FEEDBACK_ASSETS_BRANCH: "feedback-assets",
      }),
      true
    );
  });

  it("derives readable issue titles without double-prefixing", () => {
    assert.equal(
      deriveIssueTitle("bug", "", "Search bar overlaps header\nSecond line details"),
      "[Bug] Search bar overlaps header"
    );
    assert.equal(
      deriveIssueTitle("feature", "Add barcode scanner", "Detailed description"),
      "[Feature] Add barcode scanner"
    );
    assert.equal(
      deriveIssueTitle("ux", "[UX] Tighten spacing on cards", "Details"),
      "[UX] Tighten spacing on cards"
    );
  });

  it("builds deduplicated category and extra labels", () => {
    assert.deepEqual(getLabelsForCategory("bug", undefined), ["feedback", "bug"]);
    assert.deepEqual(getLabelsForCategory("feature", "triage, feedback, mobile"), [
      "feedback",
      "enhancement",
      "triage",
      "mobile",
    ]);
    assert.deepEqual(getLabelsForCategory("ux", ""), ["feedback", "ux"]);
  });

  it("sanitizes page context and caps recent errors", () => {
    const rawErrors = Array.from({ length: 15 }, (_, idx) => ({
      timestamp: `2026-12-06T00:00:${String(idx).padStart(2, "0")}Z`,
      source: "console.error",
      message: `Error #${idx}`,
    }));

    const sanitized = sanitizePageContext({
      url: "/?filter=fridge",
      pathname: "/",
      viewport: { width: 390, height: 844, devicePixelRatio: 3 },
      displayMode: "standalone",
      appState: { pantry: { activeTab: "inventory", totalItems: 12 } },
      recentErrors: rawErrors,
    });

    assert.equal(sanitized.pathname, "/");
    assert.deepEqual(sanitized.viewport, { width: 390, height: 844, devicePixelRatio: 3 });
    assert.equal(sanitized.displayMode, "standalone");
    assert.equal(sanitized.recentErrors?.length, 10);
    assert.equal(sanitized.recentErrors?.[0]?.message, "Error #5");
  });

  it("formats a structured agent-friendly GitHub issue body", () => {
    const body = buildGitHubIssueBody({
      category: "bug",
      message: "Moving milk to freezer didn't update expiry date immediately.",
      context: {
        url: "/",
        pathname: "/",
        viewport: { width: 390, height: 844, devicePixelRatio: 3 },
        displayMode: "standalone",
        capturedAt: "2026-12-06T06:00:00.000Z",
        appState: {
          pantry: {
            activeTab: "inventory",
            filter: "fridge",
            openSheet: "item_detail",
          },
        },
        recentErrors: [
          {
            timestamp: "2026-12-06T05:59:58.000Z",
            source: "console.error",
            message: "PATCH /api/inventory/1 failed",
          },
        ],
      },
      reporterEmail: "owner@example.com",
      storageMode: "supabase",
      screenshotUrl: "https://example.supabase.co/storage/v1/object/public/feedback-screenshots/2026-12/test.png",
      commitSha: "abcdef1234567890",
      deploymentEnv: "production",
    });

    assert.match(body, /## Feedback/);
    assert.match(body, /Moving milk to freezer/);
    assert.match(body, /!\[Feedback screenshot\]\(https:\/\/example\.supabase\.co/);
    assert.match(body, /\| Reporter \| owner@example\.com \|/);
    assert.match(body, /pantry\(activeTab=inventory, filter=fridge, openSheet=item_detail\)/);
    assert.match(body, /commit `abcdef12`/);
    assert.match(body, /Recent Client Errors \(1\)/);
    assert.match(body, /<summary>Full Context JSON<\/summary>/);
  });

  it("validates screenshot file type and size", () => {
    const okFile = new File([new Uint8Array(128)], "screen.png", { type: "image/png" });
    assert.deepEqual(validateScreenshotFile(okFile), { ok: true, ext: "png" });

    const emptyFile = new File([], "empty.png", { type: "image/png" });
    assert.equal(validateScreenshotFile(emptyFile).ok, false);

    const badType = new File(["hello"], "notes.txt", { type: "text/plain" });
    assert.equal(validateScreenshotFile(badType).ok, false);
  });

  it("creates a GitHub issue and retries without labels if labels cause a 422", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      calls.push({ url: String(input), body });

      if (calls.length === 1) {
        return new Response(JSON.stringify({ message: "Validation Failed: labels invalid" }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          number: 42,
          html_url: "https://github.com/acme/pantry/issues/42",
          title: body.title,
          labels: [],
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    };

    const created = await createGitHubIssue({
      title: "[Bug] Test issue",
      body: "Body text",
      labels: ["feedback", "bug"],
      env: { GITHUB_TOKEN: "pat_test", GITHUB_REPO: "acme/pantry" },
      fetchImpl: mockFetch,
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "https://api.github.com/repos/acme/pantry/issues");
    assert.deepEqual(calls[0].body.labels, ["feedback", "bug"]);
    assert.equal(calls[1].body.labels, undefined);
    assert.equal(created.number, 42);
    assert.equal(created.url, "https://github.com/acme/pantry/issues/42");
  });
});
