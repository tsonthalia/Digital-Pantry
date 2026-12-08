export type FeedbackCategory = "bug" | "feature" | "ux";

export interface GitHubRepoRef {
  owner: string;
  repo: string;
}

export interface CreatedGitHubIssue {
  number: number;
  url: string;
  title: string;
  labels: string[];
}

export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = ["bug", "feature", "ux"];
export const MAX_FEEDBACK_MESSAGE_LENGTH = 5000;
export const MAX_FEEDBACK_TITLE_LENGTH = 160;
const GITHUB_SLUG_RE = /^[A-Za-z0-9._-]+$/;

const CATEGORY_PREFIX: Record<FeedbackCategory, string> = {
  bug: "[Bug]",
  feature: "[Feature]",
  ux: "[UX]",
};

const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  bug: "bug",
  feature: "enhancement",
  ux: "ux",
};

export function isValidFeedbackCategory(value: unknown): value is FeedbackCategory {
  return value === "bug" || value === "feature" || value === "ux";
}

export function parseGitHubRepo(value: string | undefined | null): GitHubRepoRef | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  // Allow either "owner/repo" or "https://github.com/owner/repo(.git)"
  let normalized = trimmed;
  if (normalized.startsWith("https://github.com/") || normalized.startsWith("http://github.com/")) {
    normalized = normalized.replace(/^https?:\/\/github\.com\//, "");
  }
  normalized = normalized.replace(/\.git$/, "").replace(/^\/+|\/+$/g, "");

  const parts = normalized.split("/");
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!owner || !repo) return null;
  if (!GITHUB_SLUG_RE.test(owner) || !GITHUB_SLUG_RE.test(repo)) return null;

  return { owner, repo };
}

export function getConfiguredGitHubRepo(
  env: Record<string, string | undefined> = process.env
): GitHubRepoRef | null {
  const explicit = parseGitHubRepo(env.GITHUB_REPO);
  if (explicit) return explicit;

  const vercelOwner = env.VERCEL_GIT_REPO_OWNER?.trim();
  const vercelSlug = env.VERCEL_GIT_REPO_SLUG?.trim();
  if (vercelOwner && vercelSlug) {
    return parseGitHubRepo(`${vercelOwner}/${vercelSlug}`);
  }

  return null;
}

export function getConfiguredGitHubToken(
  env: Record<string, string | undefined> = process.env
): string | null {
  return env.GITHUB_TOKEN?.trim() || null;
}

export function isGitHubFeedbackConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(getConfiguredGitHubToken(env) && getConfiguredGitHubRepo(env));
}

export function deriveIssueTitle(
  category: FeedbackCategory,
  explicitTitle: string | undefined | null,
  message: string
): string {
  const prefix = CATEGORY_PREFIX[category];
  const cleanedExplicit = (explicitTitle ?? "").replace(/\s+/g, " ").trim();

  if (cleanedExplicit) {
    const hasBracketPrefix = /^\[[A-Za-z0-9 _/-]{2,20}\]\s*/.test(cleanedExplicit);
    const full = hasBracketPrefix ? cleanedExplicit : `${prefix} ${cleanedExplicit}`;
    return full.length > 110 ? `${full.slice(0, 107).trimEnd()}...` : full;
  }

  const firstLine =
    message
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .find((line) => line.length > 0) ?? "User feedback";

  const maxSummaryLen = 84;
  const summary =
    firstLine.length > maxSummaryLen
      ? `${firstLine.slice(0, maxSummaryLen - 3).trimEnd()}...`
      : firstLine;

  return `${prefix} ${summary}`;
}

export function getLabelsForCategory(
  category: FeedbackCategory,
  extraLabelsEnv: string | undefined = process.env.GITHUB_FEEDBACK_LABELS
): string[] {
  const labels = new Set<string>(["feedback", CATEGORY_LABEL[category]]);

  if (extraLabelsEnv) {
    for (const raw of extraLabelsEnv.split(",")) {
      const cleaned = raw.trim();
      if (cleaned && cleaned.length <= 50) {
        labels.add(cleaned);
      }
    }
  }

  return Array.from(labels);
}

export function buildGitHubIssueBody(message: string): string {
  return `## Feedback\n\n${message.trim()}`;
}

export async function createGitHubIssue(params: {
  title: string;
  body: string;
  labels: string[];
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<CreatedGitHubIssue> {
  const env = params.env ?? process.env;
  const fetchImpl = params.fetchImpl ?? fetch;
  const token = getConfiguredGitHubToken(env);
  const repoRef = getConfiguredGitHubRepo(env);

  if (!token || !repoRef) {
    throw new Error(
      "GitHub feedback is not configured. Set GITHUB_TOKEN and GITHUB_REPO in your environment."
    );
  }

  const endpoint = `https://api.github.com/repos/${repoRef.owner}/${repoRef.repo}/issues`;

  const postIssue = async (labels: string[]) => {
    return fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "digital-pantry-feedback",
      },
      body: JSON.stringify({
        title: params.title,
        body: params.body,
        ...(labels.length > 0 ? { labels } : {}),
      }),
    });
  };

  let usedLabels = params.labels;
  let res = await postIssue(usedLabels);

  // If the token lacks permission to create/apply labels, retry without labels so feedback is never lost
  if (res.status === 422 && usedLabels.length > 0) {
    const errText = await res.text().catch(() => "");
    if (/label/i.test(errText)) {
      usedLabels = [];
      res = await postIssue([]);
    } else {
      throw new Error(`GitHub rejected the issue (422): ${errText.slice(0, 240)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `GitHub authentication failed (${res.status}). Check that GITHUB_TOKEN has Issues: Read and write permission for ${repoRef.owner}/${repoRef.repo}.`
      );
    }
    if (res.status === 404) {
      throw new Error(
        `GitHub repository ${repoRef.owner}/${repoRef.repo} was not found or Issues are disabled.`
      );
    }
    throw new Error(`GitHub API error (${res.status}): ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    number: number;
    html_url: string;
    title: string;
    labels?: Array<{ name?: string } | string>;
  };

  const returnedLabels = Array.isArray(data.labels)
    ? data.labels
        .map((l) => (typeof l === "string" ? l : l?.name ?? ""))
        .filter((name) => name.length > 0)
    : usedLabels;

  return {
    number: data.number,
    url: data.html_url,
    title: data.title,
    labels: returnedLabels,
  };
}
