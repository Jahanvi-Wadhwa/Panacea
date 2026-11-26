import { NextResponse } from "next/server";

import { runEscalations } from "@/lib/reliable-contact/processor";
import { ConfigurationError, createRuntimeDeps } from "@/lib/reliable-contact/runtime";
import { safeEqual } from "@/lib/reliable-contact/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json(
      { error: "Cron secret is not configured." },
      { status: 500 },
    );
  }

  const header = request.headers.get("authorization") ?? "";

  if (!safeEqual(header, `Bearer ${cronSecret}`)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const summary = await runEscalations(createRuntimeDeps());

    return NextResponse.json({ success: true, ...summary });
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    console.error("Reliable Contact cron failed:", error);

    return NextResponse.json(
      { error: "An unexpected escalation error occurred." },
      { status: 500 },
    );
  }
}

// POST matches the existing /api/cron/reminders job. GET is accepted too
// because some schedulers (for example Vercel Cron) can only issue GET.
export const POST = handle;
export const GET = handle;
