
import { NextResponse } from "next/server";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Schedule = {
  id: string;
  user_id: string;
  medicine_id: string;
  dose: string;
  start_date: string;
  end_date: string | null;
  enabled: boolean;
  schedule_times: { time: string }[] | null;
};

type PushSubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

function getIndiaDateAndTime(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
  };
}

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json(
      { error: "Cron secret is not configured." },
      { status: 500 }
    );
  }

  if (
    request.headers.get("authorization") !== `Bearer ${cronSecret}`
  ) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;

  if (!publicKey || !privateKey || !subject) {
    return NextResponse.json(
      { error: "Push notification configuration is incomplete." },
      { status: 500 }
    );
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const supabase = createAdminClient();
    const now = new Date();
    const indiaNow = getIndiaDateAndTime(now);
    const currentTime = now.getTime();

    // Check a short look-back window in case the scheduled job starts late.
    // The unique reminder_deliveries constraint prevents duplicate sends.
    const windowStart = currentTime - 2 * 60 * 1000;

    const { data: schedules, error: schedulesError } = await supabase
      .from("schedules")
      .select(
        "id, user_id, medicine_id, dose, start_date, end_date, enabled, schedule_times(time)"
      )
      .eq("enabled", true)
      .lte("start_date", indiaNow.date);

    if (schedulesError) {
      console.error("Reminder schedule query failed:", {
        code: schedulesError.code,
        message: schedulesError.message,
        details: schedulesError.details,
        hint: schedulesError.hint,
        });
      return NextResponse.json(
        { error: "Couldn't load medication schedules." },
        { status: 500 }
      );
    }

    const activeSchedules = ((schedules ?? []) as Schedule[]).filter(
      (schedule) =>
        !schedule.end_date || schedule.end_date >= indiaNow.date
    );

    const medicineIds = [
      ...new Set(activeSchedules.map((schedule) => schedule.medicine_id)),
    ];

    const { data: medicines, error: medicinesError } = medicineIds.length
      ? await supabase
          .from("medicines")
          .select("id, name")
          .in("id", medicineIds)
      : { data: [], error: null };

    if (medicinesError) {
      console.error("Reminder medicine query failed:", medicinesError);
      return NextResponse.json(
        { error: "Couldn't load medicine names." },
        { status: 500 }
      );
    }

    const medicineNames = new Map(
      (medicines ?? []).map((medicine) => [medicine.id, medicine.name])
    );

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const schedule of activeSchedules) {
      for (const item of schedule.schedule_times ?? []) {
        const time = item.time.slice(0, 5);

        // Only process reminders scheduled within the recent two-minute window.
        const scheduledDate = new Date(
          `${indiaNow.date}T${time}:00+05:30`
        );
        const scheduledMillis = scheduledDate.getTime();

        if (
          scheduledMillis > currentTime ||
          scheduledMillis < windowStart
        ) {
          continue;
        }

        const scheduledTimestamp = scheduledDate.toISOString();

        // Don't send another reminder for a dose already taken.
        const { data: doseLog, error: doseLogError } = await supabase
          .from("dose_logs")
          .select("status")
          .eq("schedule_id", schedule.id)
          .eq("user_id", schedule.user_id)
          .eq("scheduled_time", scheduledTimestamp)
          .maybeSingle();

        if (doseLogError) {
          console.error("Dose status lookup failed:", doseLogError);
          failed++;
          continue;
        }

        if (doseLog?.status === "taken") {
          skipped++;
          continue;
        }

        // Claim this reminder. The database unique constraint ensures that
        // concurrent cron runs cannot both claim the same scheduled dose.
        const { data: delivery, error: claimError } = await supabase
          .from("reminder_deliveries")
          .upsert(
            {
              user_id: schedule.user_id,
              schedule_id: schedule.id,
              scheduled_time: scheduledTimestamp,
              reminder_type: "scheduled",
              status: "pending",
            },
            {
              onConflict: "schedule_id,scheduled_time,reminder_type",
              ignoreDuplicates: true,
            }
          )
          .select("id")
          .maybeSingle();

        if (claimError) {
          console.error("Reminder claim failed:", claimError);
          failed++;
          continue;
        }

        // No returned row means this reminder was already claimed before.
        if (!delivery) {
          skipped++;
          continue;
        }

        const { data: subscriptions, error: subscriptionsError } =
          await supabase
            .from("push_subscriptions")
            .select("id, endpoint, p256dh, auth")
            .eq("user_id", schedule.user_id);

        if (subscriptionsError) {
          console.error("Push subscription lookup failed:", subscriptionsError);

          await supabase
            .from("reminder_deliveries")
            .update({ status: "failed" })
            .eq("id", delivery.id);

          failed++;
          continue;
        }

        const medicineName =
          medicineNames.get(schedule.medicine_id) ?? "Your medication";

        const payload = JSON.stringify({
          title: "Panacea medication reminder",
          body: `It's time for ${medicineName}${schedule.dose ? ` (${schedule.dose})` : ""}.`,
          url: "/dashboard",
          tag: `panacea-dose-${schedule.id}-${scheduledMillis}`,
        });

        let deliveredToDevice = false;

        for (const subscription of (subscriptions ?? []) as PushSubscriptionRow[]) {
          try {
            await webpush.sendNotification(
              {
                endpoint: subscription.endpoint,
                keys: {
                  p256dh: subscription.p256dh,
                  auth: subscription.auth,
                },
              },
              payload
            );

            deliveredToDevice = true;
          } catch (pushError) {
            const statusCode = (
              pushError as { statusCode?: number }
            ).statusCode;

            console.error("Push notification delivery failed:", statusCode);

            // Remove subscriptions that the push provider has invalidated.
            if (statusCode === 404 || statusCode === 410) {
              await supabase
                .from("push_subscriptions")
                .delete()
                .eq("id", subscription.id)
                .eq("user_id", schedule.user_id);
            }
          }
        }

        const deliveryStatus = deliveredToDevice ? "sent" : "failed";

        const { error: updateDeliveryError } = await supabase
          .from("reminder_deliveries")
          .update({
            status: deliveryStatus,
            sent_at: deliveredToDevice ? new Date().toISOString() : null,
          })
          .eq("id", delivery.id);

        if (updateDeliveryError) {
          console.error("Couldn't update reminder delivery:", updateDeliveryError);
        }

        if (deliveredToDevice) {
          sent++;
        } else {
          failed++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      checkedAt: now.toISOString(),
      sent,
      skipped,
      failed,
    });
  } catch (error) {
    console.error("Reminder cron failed:", error);

    return NextResponse.json(
      { error: "An unexpected reminder error occurred." },
      { status: 500 }
    );
  }
}