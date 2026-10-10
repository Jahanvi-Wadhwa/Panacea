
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

type DeliveryRow = {
  id: string;
  status: "pending" | "sent" | "failed";
  created_at: string;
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

  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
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

    // Check the last five minutes to tolerate delayed cron executions.
    const windowStart = currentTime - 5 * 60 * 1000;

    const { data: schedules, error: schedulesError } = await supabase
      .from("schedules")
      .select(
        "id, user_id, medicine_id, dose, start_date, end_date, enabled, schedule_times(time)"
      )
      .eq("enabled", true)
      .lte("start_date", indiaNow.date);

    if (schedulesError) {
      console.error("Reminder schedule query failed:", schedulesError);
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

        if (
          doseLog?.status === "taken" ||
          doseLog?.status === "skipped"
        ) {
          skipped++;
          continue;
        }

        // Read any existing delivery before deciding whether to send.
        const { data: existing, error: existingError } = await supabase
          .from("reminder_deliveries")
          .select("id, status, created_at")
          .eq("schedule_id", schedule.id)
          .eq("scheduled_time", scheduledTimestamp)
          .eq("reminder_type", "scheduled")
          .maybeSingle();

        if (existingError) {
          console.error("Reminder delivery lookup failed:", existingError);
          failed++;
          continue;
        }

        const delivery = existing as DeliveryRow | null;

        if (delivery?.status === "sent") {
          skipped++;
          continue;
        }

        // Avoid retrying a recent pending attempt while it may still be running.
        if (
          delivery?.status === "pending" &&
          currentTime - new Date(delivery.created_at).getTime() <
            5 * 60 * 1000
        ) {
          skipped++;
          continue;
        }

        let deliveryId: string;

        if (delivery) {
          // A failed or stale attempt can be retried.
          const { data: updated, error: retryError } = await supabase
            .from("reminder_deliveries")
            .update({
              status: "pending",
              sent_at: null,
              created_at: now.toISOString(),
            })
            .eq("id", delivery.id)
            .select("id")
            .maybeSingle();

          if (retryError || !updated) {
            console.error("Couldn't retry reminder delivery:", retryError);
            failed++;
            continue;
          }

          deliveryId = updated.id;
        } else {
          // The unique constraint prevents two rows for the same reminder.
          const { data: inserted, error: insertError } = await supabase
            .from("reminder_deliveries")
            .insert({
              user_id: schedule.user_id,
              schedule_id: schedule.id,
              scheduled_time: scheduledTimestamp,
              reminder_type: "scheduled",
              status: "pending",
            })
            .select("id")
            .maybeSingle();

          if (insertError || !inserted) {
            // Another invocation may have created this row first.
            console.error("Couldn't claim reminder delivery:", insertError);
            skipped++;
            continue;
          }

          deliveryId = inserted.id;
        }

        const { data: subscriptions, error: subscriptionsError } =
          await supabase
            .from("push_subscriptions")
            .select("id, endpoint, p256dh, auth")
            .eq("user_id", schedule.user_id);

        if (subscriptionsError) {
          console.error(
            "Push subscription lookup failed:",
            subscriptionsError
          );

          await supabase
            .from("reminder_deliveries")
            .update({ status: "failed" })
            .eq("id", deliveryId);

          failed++;
          continue;
        }

        const medicineName =
          medicineNames.get(schedule.medicine_id) ?? "Your medication";

        const payload = JSON.stringify({
          title: "Panacea medication reminder",
          body: `It's time for ${medicineName}${
            schedule.dose ? ` (${schedule.dose})` : ""
          }.`,
          url: "/dashboard",
          tag: `panacea-dose-${schedule.id}-${scheduledMillis}`,
        });

        let deliveredToDevice = false;

        for (const subscription of (subscriptions ??
          []) as PushSubscriptionRow[]) {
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

            console.error("Push notification delivery failed:", {
              statusCode,
            });

            if (statusCode === 404 || statusCode === 410) {
              const { error: deleteError } = await supabase
                .from("push_subscriptions")
                .delete()
                .eq("id", subscription.id)
                .eq("user_id", schedule.user_id);

              if (deleteError) {
                console.error(
                  "Couldn't remove invalid subscription:",
                  deleteError
                );
              }
            }
          }
        }

        const { error: updateDeliveryError } = await supabase
          .from("reminder_deliveries")
          .update({
            status: deliveredToDevice ? "sent" : "failed",
            sent_at: deliveredToDevice ? new Date().toISOString() : null,
          })
          .eq("id", deliveryId);

        if (updateDeliveryError) {
          console.error(
            "Couldn't update reminder delivery:",
            updateDeliveryError
          );
          failed++;
        } else if (deliveredToDevice) {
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