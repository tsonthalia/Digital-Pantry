import { NextRequest, NextResponse } from "next/server";
import {
  buildGitHubIssueBody,
  createGitHubIssue,
  deriveIssueTitle,
  getLabelsForCategory,
  isGitHubFeedbackConfigured,
  isScreenshotUploadConfigured,
  isValidFeedbackCategory,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  MAX_FEEDBACK_TITLE_LENGTH,
  sanitizePageContext,
  uploadFeedbackScreenshot,
  validateScreenshotFile,
  type FeedbackCategory,
} from "@/lib/feedback";
import { resolvePantryContext } from "@/lib/pantry-context";

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_SUBMISSIONS = 10;
const submissionTimestamps = new Map<string, number[]>();

function checkRateLimit(key: string, nowMs: number = Date.now()): boolean {
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
  const recent = (submissionTimestamps.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_SUBMISSIONS) {
    submissionTimestamps.set(key, recent);
    return false;
  }
  recent.push(nowMs);
  submissionTimestamps.set(key, recent);
  return true;
}

export async function GET() {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    return NextResponse.json({
      configured: isGitHubFeedbackConfigured(),
      screenshotsSupported: isScreenshotUploadConfigured(),
    });
  } catch (err) {
    console.error("GET /api/feedback error:", err);
    return NextResponse.json({ error: "Failed to check feedback configuration" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!isGitHubFeedbackConfigured()) {
      return NextResponse.json(
        {
          error:
            "GitHub feedback is not configured yet. Add GITHUB_TOKEN and GITHUB_REPO to your environment variables.",
          code: "GITHUB_NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }

    const rateKey = ctx.userEmail ?? ctx.pantryId;
    if (!checkRateLimit(rateKey)) {
      return NextResponse.json(
        { error: "You've submitted several feedback items recently. Please wait a few minutes and try again." },
        { status: 429 }
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    let rawCategory: unknown = "bug";
    let rawTitle: unknown = "";
    let rawMessage: unknown = "";
    let rawContext: unknown = {};
    let screenshotFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      rawCategory = formData.get("category") ?? "bug";
      rawTitle = formData.get("title") ?? "";
      rawMessage = formData.get("message") ?? "";

      const contextField = formData.get("context");
      if (typeof contextField === "string" && contextField.trim()) {
        try {
          rawContext = JSON.parse(contextField);
        } catch {
          rawContext = {};
        }
      }

      const fileField = formData.get("screenshot");
      if (fileField instanceof File && fileField.size > 0) {
        screenshotFile = fileField;
      }
    } else if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
      }
      rawCategory = body.category ?? "bug";
      rawTitle = body.title ?? "";
      rawMessage = body.message ?? "";
      rawContext = body.context ?? {};
    } else {
      return NextResponse.json(
        { error: "Unsupported content type. Send multipart/form-data or application/json." },
        { status: 415 }
      );
    }

    const category: FeedbackCategory = isValidFeedbackCategory(rawCategory) ? rawCategory : "bug";
    const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
    const message = typeof rawMessage === "string" ? rawMessage.trim() : "";

    if (!message) {
      return NextResponse.json({ error: "Please enter your feedback before submitting." }, { status: 400 });
    }
    if (message.length > MAX_FEEDBACK_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `Feedback message is too long (max ${MAX_FEEDBACK_MESSAGE_LENGTH} characters).` },
        { status: 400 }
      );
    }
    if (title.length > MAX_FEEDBACK_TITLE_LENGTH) {
      return NextResponse.json(
        { error: `Title is too long (max ${MAX_FEEDBACK_TITLE_LENGTH} characters).` },
        { status: 400 }
      );
    }

    if (screenshotFile) {
      const validation = validateScreenshotFile(screenshotFile);
      if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
    }

    const pageContext = sanitizePageContext(rawContext);

    let screenshotUrl: string | null = null;
    let warning: string | undefined;

    if (screenshotFile) {
      const uploadResult = await uploadFeedbackScreenshot({ file: screenshotFile });
      screenshotUrl = uploadResult.url;
      warning = uploadResult.warning;
    }

    const issueTitle = deriveIssueTitle(category, title, message);
    const labels = getLabelsForCategory(category);
    const issueBody = buildGitHubIssueBody({
      category,
      message,
      context: pageContext,
      reporterEmail: ctx.userEmail,
      storageMode: ctx.mode,
      screenshotUrl,
      screenshotNote: !screenshotUrl && warning ? warning : null,
      commitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      deploymentEnv: process.env.VERCEL_ENV ?? null,
    });

    const issue = await createGitHubIssue({
      title: issueTitle,
      body: issueBody,
      labels,
    });

    return NextResponse.json(
      {
        issue,
        screenshotUploaded: Boolean(screenshotUrl),
        ...(warning ? { warning } : {}),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/feedback error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit feedback" },
      { status: 500 }
    );
  }
}
