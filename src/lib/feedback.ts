import crypto from "node:crypto";
import {
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
  isSupabaseAuthConfigured,
} from "./supabase/config.ts";

export type FeedbackCategory = "bug" | "feature" | "ux";

export interface FeedbackClientError {
  timestamp: string;
  source: "console.error" | "error" | "unhandledrejection" | "fetch";
  message: string;
}

export interface FeedbackViewport {
  width: number;
  height: number;
  devicePixelRatio?: number;
}

export interface FeedbackPageContext {
  url?: string;
  pathname?: string;
  referrer?: string;
  pageTitle?: string;
  viewport?: FeedbackViewport;
  displayMode?: "standalone" | "browser";
  userAgent?: string;
  timezone?: string;
  capturedAt?: string;
  appState?: Record<string, unknown>;
  recentErrors?: FeedbackClientError[];
}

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

export interface ScreenshotUploadResult {
  url: string | null;
  warning?: string;
}

export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = ["bug", "feature", "ux"];
export const MAX_FEEDBACK_MESSAGE_LENGTH = 5000;
export const MAX_FEEDBACK_TITLE_LENGTH = 160;
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB
export const SCREENSHOT_BUCKET_NAME = "feedback-screenshots";

const ALLOWED_IMAGE_MIME_TYPES = new Map<string, string>([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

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

export function isSupabaseScreenshotStorageAvailable(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env === process.env) {
    return Boolean(
      isSupabaseAuthConfigured() && getSupabaseUrl() && getSupabaseServiceRoleKey()
    );
  }
  return Boolean(
    (env.SUPABASE_URL?.trim() || env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
      env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function isScreenshotUploadConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (isSupabaseScreenshotStorageAvailable(env)) return true;
  if (isGitHubFeedbackConfigured(env) && Boolean(env.GITHUB_FEEDBACK_ASSETS_BRANCH?.trim())) {
    return true;
  }
  return false;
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

function truncateString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 3)}...` : trimmed;
}

function sanitizeFiniteNumber(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value * 100) / 100;
}

export function sanitizePageContext(raw: unknown): FeedbackPageContext {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const obj = raw as Record<string, unknown>;
  const ctx: FeedbackPageContext = {};

  const url = truncateString(obj.url, 500);
  if (url) ctx.url = url;

  const pathname = truncateString(obj.pathname, 300);
  if (pathname) ctx.pathname = pathname;

  const referrer = truncateString(obj.referrer, 300);
  if (referrer) ctx.referrer = referrer;

  const pageTitle = truncateString(obj.pageTitle, 200);
  if (pageTitle) ctx.pageTitle = pageTitle;

  if (obj.viewport && typeof obj.viewport === "object" && !Array.isArray(obj.viewport)) {
    const vp = obj.viewport as Record<string, unknown>;
    const width = sanitizeFiniteNumber(vp.width);
    const height = sanitizeFiniteNumber(vp.height);
    const dpr = sanitizeFiniteNumber(vp.devicePixelRatio);
    if (width !== undefined && height !== undefined) {
      ctx.viewport = {
        width: Math.round(width),
        height: Math.round(height),
        ...(dpr !== undefined ? { devicePixelRatio: dpr } : {}),
      };
    }
  }

  if (obj.displayMode === "standalone" || obj.displayMode === "browser") {
    ctx.displayMode = obj.displayMode;
  }

  const userAgent = truncateString(obj.userAgent, 300);
  if (userAgent) ctx.userAgent = userAgent;

  const timezone = truncateString(obj.timezone, 100);
  if (timezone) ctx.timezone = timezone;

  const capturedAt = truncateString(obj.capturedAt, 64);
  if (capturedAt) ctx.capturedAt = capturedAt;

  if (obj.appState && typeof obj.appState === "object" && !Array.isArray(obj.appState)) {
    try {
      const serialized = JSON.stringify(obj.appState);
      if (serialized.length <= 6000) {
        ctx.appState = JSON.parse(serialized) as Record<string, unknown>;
      } else {
        ctx.appState = { _truncated: true, preview: serialized.slice(0, 1500) };
      }
    } catch {
      // Ignore unserializable state
    }
  }

  if (Array.isArray(obj.recentErrors)) {
    const allowedSources = new Set(["console.error", "error", "unhandledrejection", "fetch"]);
    const errors: FeedbackClientError[] = [];
    for (const entry of obj.recentErrors.slice(-10)) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const source =
        typeof e.source === "string" && allowedSources.has(e.source)
          ? (e.source as FeedbackClientError["source"])
          : "error";
      const message = truncateString(e.message, 300);
      const timestamp = truncateString(e.timestamp, 64) ?? new Date().toISOString();
      if (message) {
        errors.push({ timestamp, source, message });
      }
    }
    if (errors.length > 0) {
      ctx.recentErrors = errors;
    }
  }

  return ctx;
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function summarizeAppState(appState: Record<string, unknown> | undefined): string {
  if (!appState) return "—";
  const parts: string[] = [];

  for (const [section, value] of Object.entries(appState)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = value as Record<string, unknown>;
      const nestedParts = Object.entries(nested)
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .slice(0, 6)
        .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
      if (nestedParts.length > 0) {
        parts.push(`${section}(${nestedParts.join(", ")})`);
      }
    } else if (value !== null && value !== undefined && value !== "") {
      parts.push(`${section}=${String(value)}`);
    }
  }

  const summary = parts.join("; ");
  if (!summary) return "—";
  return summary.length > 220 ? `${summary.slice(0, 217)}...` : summary;
}

export interface BuildIssueBodyInput {
  category: FeedbackCategory;
  message: string;
  context: FeedbackPageContext;
  reporterEmail: string | null;
  storageMode: "supabase" | "sqlite";
  screenshotUrl?: string | null;
  screenshotNote?: string | null;
  commitSha?: string | null;
  deploymentEnv?: string | null;
}

export function buildGitHubIssueBody(input: BuildIssueBodyInput): string {
  const {
    category,
    message,
    context,
    reporterEmail,
    storageMode,
    screenshotUrl,
    screenshotNote,
    commitSha,
    deploymentEnv,
  } = input;

  const lines: string[] = [];

  lines.push("## Feedback");
  lines.push("");
  lines.push(message.trim());
  lines.push("");

  if (screenshotUrl) {
    lines.push("## Screenshot");
    lines.push("");
    lines.push(`![Feedback screenshot](${screenshotUrl})`);
    lines.push("");
  } else if (screenshotNote) {
    lines.push("## Screenshot");
    lines.push("");
    lines.push(`> ${screenshotNote}`);
    lines.push("");
  }

  const viewportStr = context.viewport
    ? `${context.viewport.width}x${context.viewport.height}${
        context.viewport.devicePixelRatio ? ` (@${context.viewport.devicePixelRatio}x)` : ""
      }`
    : "—";

  const shortSha = commitSha ? commitSha.slice(0, 8) : null;
  const envSummary = [
    storageMode,
    deploymentEnv || null,
    shortSha ? `commit \`${shortSha}\`` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const rows: Array<[string, string]> = [
    ["Category", `\`${category}\``],
    ["Page", context.url || context.pathname || "—"],
    ["App State", summarizeAppState(context.appState)],
    ["Reporter", reporterEmail || "local user"],
    ["Viewport / Mode", `${viewportStr} (${context.displayMode ?? "browser"})`],
    ["Environment", envSummary || storageMode],
    ["Captured At", context.capturedAt || new Date().toISOString()],
  ];

  lines.push("## Page & Environment Context");
  lines.push("");
  lines.push("| Field | Value |");
  lines.push("| --- | --- |");
  for (const [label, value] of rows) {
    lines.push(`| ${label} | ${escapeTableCell(value)} |`);
  }
  lines.push("");

  if (context.recentErrors && context.recentErrors.length > 0) {
    lines.push(`<details>`);
    lines.push(`<summary>Recent Client Errors (${context.recentErrors.length})</summary>`);
    lines.push("");
    lines.push("```text");
    for (const err of context.recentErrors) {
      lines.push(`[${err.timestamp}] (${err.source}) ${err.message}`);
    }
    lines.push("```");
    lines.push("");
    lines.push("</details>");
    lines.push("");
  }

  const fullMetadata = {
    category,
    reporter: reporterEmail ?? "local",
    storageMode,
    deploymentEnv: deploymentEnv ?? null,
    commitSha: commitSha ?? null,
    page: {
      url: context.url ?? null,
      pathname: context.pathname ?? null,
      referrer: context.referrer ?? null,
      pageTitle: context.pageTitle ?? null,
      viewport: context.viewport ?? null,
      displayMode: context.displayMode ?? null,
      timezone: context.timezone ?? null,
      userAgent: context.userAgent ?? null,
      capturedAt: context.capturedAt ?? null,
    },
    appState: context.appState ?? null,
  };

  lines.push("<details>");
  lines.push("<summary>Full Context JSON</summary>");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(fullMetadata, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("</details>");

  return lines.join("\n");
}

export function validateScreenshotFile(file: File): { ok: true; ext: string } | { ok: false; error: string } {
  if (file.size === 0) {
    return { ok: false, error: "Attached screenshot is empty." };
  }
  if (file.size > MAX_SCREENSHOT_BYTES) {
    return { ok: false, error: "Screenshot is too large (max 5 MB)." };
  }
  const ext = ALLOWED_IMAGE_MIME_TYPES.get(file.type.toLowerCase());
  if (!ext) {
    return {
      ok: false,
      error: "Unsupported screenshot format. Please use PNG, JPEG, WebP, or GIF.",
    };
  }
  return { ok: true, ext };
}

async function uploadToSupabaseStorage(
  buffer: Buffer,
  contentType: string,
  objectPath: string
): Promise<string> {
  const { createSupabaseAdminClient } = await import("./supabase/admin.ts");
  const admin = createSupabaseAdminClient();

  const tryUpload = () =>
    admin.storage.from(SCREENSHOT_BUCKET_NAME).upload(objectPath, buffer, {
      contentType,
      upsert: false,
      cacheControl: "31536000",
    });

  let { error } = await tryUpload();

  if (error && /bucket.*not found|not found/i.test(error.message)) {
    const { error: createErr } = await admin.storage.createBucket(SCREENSHOT_BUCKET_NAME, {
      public: true,
      fileSizeLimit: MAX_SCREENSHOT_BYTES,
      allowedMimeTypes: Array.from(ALLOWED_IMAGE_MIME_TYPES.keys()),
    });

    if (createErr && !/already exists/i.test(createErr.message)) {
      throw new Error(`Failed to initialize screenshot bucket: ${createErr.message}`);
    }

    const retry = await tryUpload();
    error = retry.error;
  }

  if (error) {
    throw new Error(`Failed to upload screenshot to Supabase Storage: ${error.message}`);
  }

  const { data } = admin.storage.from(SCREENSHOT_BUCKET_NAME).getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error("Supabase Storage did not return a public URL for the uploaded screenshot.");
  }

  return data.publicUrl;
}

async function uploadToGitHubAssetsBranch(
  buffer: Buffer,
  objectPath: string,
  repoRef: GitHubRepoRef,
  token: string,
  branch: string
): Promise<string> {
  const filePath = `feedback-screenshots/${objectPath}`;
  const encodedPath = filePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const res = await fetch(
    `https://api.github.com/repos/${repoRef.owner}/${repoRef.repo}/contents/${encodedPath}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "digital-pantry-feedback",
      },
      body: JSON.stringify({
        message: `Add feedback screenshot ${objectPath}`,
        content: buffer.toString("base64"),
        branch,
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GitHub screenshot upload failed (${res.status}): ${text.slice(0, 200)}`);
  }

  return `https://github.com/${repoRef.owner}/${repoRef.repo}/blob/${encodeURIComponent(branch)}/${filePath}?raw=true`;
}

export async function uploadFeedbackScreenshot(params: {
  file: File;
  env?: Record<string, string | undefined>;
}): Promise<ScreenshotUploadResult> {
  const env = params.env ?? process.env;
  const validation = validateScreenshotFile(params.file);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const now = new Date();
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const objectPath = `${ym}/${crypto.randomUUID()}.${validation.ext}`;
  const buffer = Buffer.from(await params.file.arrayBuffer());

  if (isSupabaseScreenshotStorageAvailable(env)) {
    try {
      const url = await uploadToSupabaseStorage(buffer, params.file.type, objectPath);
      return { url };
    } catch (err) {
      console.error("Supabase screenshot upload failed:", err);
      return {
        url: null,
        warning:
          "Screenshot could not be uploaded to storage, so the issue was created without the image.",
      };
    }
  }

  const assetsBranch = env.GITHUB_FEEDBACK_ASSETS_BRANCH?.trim();
  const repoRef = getConfiguredGitHubRepo(env);
  const token = getConfiguredGitHubToken(env);
  if (assetsBranch && repoRef && token) {
    try {
      const url = await uploadToGitHubAssetsBranch(buffer, objectPath, repoRef, token, assetsBranch);
      return { url };
    } catch (err) {
      console.error("GitHub assets branch screenshot upload failed:", err);
      return {
        url: null,
        warning:
          "Screenshot upload to the GitHub assets branch failed, so the issue was created without the image.",
      };
    }
  }

  return {
    url: null,
    warning:
      "Screenshot hosting isn't configured in local SQLite mode (configure Supabase or GITHUB_FEEDBACK_ASSETS_BRANCH to upload images). Issue was still created.",
  };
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
