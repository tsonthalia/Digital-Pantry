import { NextRequest, NextResponse } from "next/server";
import { verifyInviteCode } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    if (!isSupabaseAuthConfigured()) {
      return NextResponse.json(
        { error: "Accounts require Supabase Auth configuration." },
        { status: 503 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
      inviteCode?: string;
      pantryName?: string;
    };

    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const inviteCode = body.inviteCode ?? "";
    const pantryName = (body.pantryName ?? "").trim() || "My Pantry";

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }

    const inviteOk = await verifyInviteCode(inviteCode);
    if (!inviteOk) {
      return NextResponse.json({ error: "Invalid invite code." }, { status: 403 });
    }

    const admin = createSupabaseAdminClient();

    // Instant signup: create user with email_confirm: true so no confirmation email is needed
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (createError || !created.user) {
      const msg = createError?.message ?? "Could not create account.";
      const friendly = msg.toLowerCase().includes("already")
        ? "An account with that email already exists. Try signing in instead."
        : msg;
      return NextResponse.json({ error: friendly }, { status: 400 });
    }

    // Create the user's private pantry & membership row
    const { data: pantry, error: pantryError } = await admin
      .from("pantries")
      .insert({ name: pantryName })
      .select("id")
      .single();

    if (pantryError || !pantry) {
      console.error("Failed to create initial pantry:", pantryError);
      return NextResponse.json(
        { error: "Account created, but failed to initialize pantry." },
        { status: 500 }
      );
    }

    const { error: memberError } = await admin.from("pantry_members").insert({
      pantry_id: pantry.id,
      user_id: created.user.id,
      role: "owner",
    });

    if (memberError) {
      console.error("Failed to link pantry membership:", memberError);
      return NextResponse.json(
        { error: "Account created, but failed to link pantry membership." },
        { status: 500 }
      );
    }

    // Sign the new user in immediately so HttpOnly session cookies are set
    const supabase = await createSupabaseServerClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      return NextResponse.json(
        { error: "Account created! Please sign in with your email and password." },
        { status: 201 }
      );
    }

    return NextResponse.json(
      { ok: true, user: { id: created.user.id, email: created.user.email } },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/auth/signup error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create account" },
      { status: 500 }
    );
  }
}
