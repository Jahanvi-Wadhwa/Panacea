import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "Please sign in." },
      { status: 401 }
    );
  }

  const now = new Date();

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const todayStart = new Date(`${today}T00:00:00+05:30`);
  const twoHoursAgo = new Date(now.getTime() - 120 * 60 * 1000);

  if (twoHoursAgo <= todayStart) {
    return NextResponse.json({ updated: 0, inserted: 0 });
  }

  const { data: schedules, error: schedulesError } = await supabase
    .from("schedules")
    .select(
      "id, start_date, end_date, enabled, schedule_times(time)"
    )
    .eq("user_id", user.id)
    .eq("enabled", true)
    .lte("start_date", today);

  if (schedulesError) {
    return NextResponse.json(
      { error: "Couldn't load schedules." },
      { status: 500 }
    );
  }

  const candidates: {
    schedule_id: string;
    user_id: string;
    scheduled_time: string;
    status: string;
  }[] = [];

  for (const schedule of schedules ?? []) {
    if (schedule.end_date && schedule.end_date < today) {
      continue;
    }

    for (const item of schedule.schedule_times ?? []) {
      const scheduledTimestamp = new Date(
        `${today}T${item.time.slice(0, 5)}:00+05:30`
      );

      if (scheduledTimestamp > twoHoursAgo) {
        continue;
      }

      candidates.push({
        schedule_id: schedule.id,
        user_id: user.id,
        scheduled_time: scheduledTimestamp.toISOString(),
        status: "missed",
      });
    }
  }

  let updated = 0;
  let inserted = 0;

  for (const candidate of candidates) {
    const { data: existing, error: findError } = await supabase
      .from("dose_logs")
      .select("id, status")
      .eq("schedule_id", candidate.schedule_id)
      .eq("user_id", user.id)
      .eq("scheduled_time", candidate.scheduled_time)
      .maybeSingle();

    if (findError) {
      return NextResponse.json(
        { error: "Couldn't check existing dose records." },
        { status: 500 }
      );
    }

    if (existing) {
      if (existing.status === "scheduled") {
        const { data: updatedRows, error: updateError } = await supabase
          .from("dose_logs")
          .update({ status: "missed" })
          .eq("id", existing.id)
          .eq("user_id", user.id)
          .eq("status", "scheduled")
          .select("id");

        if (updateError) {
          return NextResponse.json(
            { error: "Couldn't update a missed dose." },
            { status: 500 }
          );
        }

        updated += updatedRows?.length ?? 0;
      }
    } else {
      const { error: insertError } = await supabase
        .from("dose_logs")
        .insert(candidate);

      if (insertError) {
        return NextResponse.json(
          { error: "Couldn't save a missed dose." },
          { status: 500 }
        );
      }

      inserted++;
    }
  }

  return NextResponse.json({ updated, inserted });
}