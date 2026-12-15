import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildGitHubIssueBody,
  createGitHubIssue,
  deriveIssueTitle,
  getConfiguredGitHubRepo,
  getLabelsForCategory,
  isGitHubFeedbackConfigured,
  parseGitHubRepo,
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

  it("generates a short title from the first sentence and trims at a word boundary", () => {
    assert.equal(deriveIssueTitle("bug", "", "  Open button is slow. It takes several seconds."),
      "[Bug] Open button is slow");
    assert.equal(deriveIssueTitle("ux", "", "The shopping list should remember which ingredients were already checked yesterday"),
      "[UX] The shopping list should remember which ingredients were...");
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

  it("formats the issue body from the submitted message", () => {
    assert.equal(buildGitHubIssueBody("  A recipe failed to save.  "), "## Feedback\n\nA recipe failed to save.");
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
