"use client";

import { useEffect } from "react";

export function MissedDoseSync() {
  useEffect(() => {
    fetch("/api/doses/sync-missed", {
      method: "POST",
    }).catch((error) => {
      console.error("Missed-dose sync failed:", error);
    });
  }, []);

  return null;
}