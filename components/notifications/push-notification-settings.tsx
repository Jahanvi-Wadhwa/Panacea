
"use client";

import { useEffect, useState } from "react";

type NotificationState =
  | "checking"
  | "unsupported"
  | "disabled"
  | "enabled"
  | "blocked"
  | "error";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; i++) {
    output[i] = rawData.charCodeAt(i);
  }

  return output;
}

export function PushNotificationSettings() {
  const [state, setState] = useState<NotificationState>("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function checkStatus() {
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (!cancelled) setState("unsupported");
        return;
      }

      try {
        const registration = await navigator.serviceWorker.register("/sw.js");
        const subscription = await registration.pushManager.getSubscription();

        if (cancelled) return;

        if (Notification.permission === "denied") {
          setState("blocked");
        } else if (subscription) {
          setState("enabled");
        } else {
          setState("disabled");
        }
      } catch {
        if (!cancelled) {
          setState("error");
          setMessage("Could not initialize browser notifications.");
        }
      }
    }

    void checkStatus();

    return () => {
      cancelled = true;
    };
  }, []);

  async function enableNotifications() {
    setBusy(true);
    setMessage("");

    try {
      if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
        throw new Error("The VAPID public key is not configured.");
      }

      const permission = await Notification.requestPermission();

      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "disabled");
        setMessage(
          permission === "denied"
            ? "Notifications are blocked in your browser settings."
            : "Notification permission wasn't granted."
        );
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(
            process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
          ).buffer as ArrayBuffer,
        });
      }

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription }),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Failed to save your subscription.");
      }

      setState("enabled");
      setMessage("Push notifications are enabled for this browser.");
    } catch (error) {
      setState("error");
      setMessage(
        error instanceof Error ? error.message : "Something went wrong."
      );
    } finally {
      setBusy(false);
    }
  }

  async function disableNotifications() {
    setBusy(true);
    setMessage("");

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        const response = await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });

        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || "Failed to remove the subscription.");
        }

        await subscription.unsubscribe();
      }

      setState("disabled");
      setMessage("Push notifications are disabled for this browser.");
    } catch (error) {
      setState("error");
      setMessage(
        error instanceof Error ? error.message : "Something went wrong."
      );
    } finally {
      setBusy(false);
    }
  }

  if (state === "checking") {
    return <p className="text-sm text-muted-foreground">Checking notifications…</p>;
  }

  if (state === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">
        This browser does not support push notifications.
      </p>
    );
  }

  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-medium">Push notifications</h3>
        <p className="text-sm text-muted-foreground">
          Receive medication reminders through this browser.
        </p>
      </div>

      {state === "enabled" ? (
        <button
          type="button"
          onClick={disableNotifications}
          disabled={busy}
          className="rounded-md border px-4 py-2 text-sm disabled:opacity-50"
        >
          {busy ? "Please wait…" : "Disable notifications"}
        </button>
      ) : (
        <button
          type="button"
          onClick={enableNotifications}
          disabled={busy || state === "blocked"}
          className="rounded-md border px-4 py-2 text-sm disabled:opacity-50"
        >
          {busy ? "Please wait…" : "Enable notifications"}
        </button>
      )}

      {state === "blocked" && (
        <p className="text-sm text-muted-foreground">
          Allow notifications for Panacea in your browser's site settings first.
        </p>
      )}

      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </section>
  );
}