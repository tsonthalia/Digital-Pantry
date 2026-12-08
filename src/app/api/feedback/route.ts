import { NextRequest, NextResponse } from "next/server";
import {
  buildGitHubIssueBody,
  createGitHubIssue,
  deriveIssueTitle,
  getLabelsForCategory,
  isGitHubFeedbackConfigured,
  isValidFeedbackCategory,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  MAX_FEEDBACK_TITLE_LENGTH,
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

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      rawCategory = formData.get("category") ?? "bug";
      rawTitle = formData.get("title") ?? "";
      rawMessage = formData.get("message") ?? "";
    } else if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
      }
      rawCategory = body.category ?? "bug";
      rawTitle = body.title ?? "";
      rawMessage = body.message ?? "";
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

    const issueTitle = deriveIssueTitle(category, title, message);
    const labels = getLabelsForCategory(category);
    const issue = await createGitHubIssue({
      title: issueTitle,
      body: buildGitHubIssueBody(message),
      labels,
    });

    return NextResponse.json({ issue }, { status: 201 });
  } catch (err) {
    console.error("POST /api/feedback error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit feedback" },
      { status: 500 }
    );
  }
}
