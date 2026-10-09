
import { NextResponse } from "next/server";
import webpush from "web-push";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  try {
    // This endpoint is for local development testing only.
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "Test notifications are disabled in production." },
        { status: 404 }
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please sign in first." },
        { status: 401 }
      );
    }

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;

    if (!publicKey || !privateKey || !subject) {
      return NextResponse.json(
        { error: "Push notifications are not configured on the server." },
        { status: 500 }
      );
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const { data: subscriptions, error: queryError } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", user.id);

    if (queryError) {
      console.error("Push subscription lookup failed:", queryError);
      return NextResponse.json(
        { error: "Could not load notification subscriptions." },
        { status: 500 }
      );
    }

    if (!subscriptions?.length) {
      return NextResponse.json(
        { error: "No notification subscription found for this account." },
        { status: 404 }
      );
    }

    const payload = JSON.stringify({
      title: "Panacea test",
      body: "Your browser notifications are working!",
      url: "/dashboard",
      tag: "panacea-test-notification",
    });

    const results = await Promise.all(
      subscriptions.map(async (subscription) => {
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

          return { success: true };
        } catch (error) {
          console.error("Push delivery failed:", error);
          return { success: false };
        }
      })
    );

    const sent = results.filter((result) => result.success).length;

    return NextResponse.json({
      success: sent > 0,
      sent,
      total: results.length,
    });
  } catch (error) {
    console.error("Push sender error:", error);

    return NextResponse.json(
      { error: "Could not send the notification." },
      { status: 500 }
    );
  }
}