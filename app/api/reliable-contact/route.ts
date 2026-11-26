import { NextResponse } from "next/server";

import {
  DEFAULT_ESCALATION_DELAY_MINUTES,
  DEFAULT_TIMEZONE,
  isValidEscalationDelay,
} from "@/lib/reliable-contact/constants";
import { normalizePhone } from "@/lib/reliable-contact/phone";
import { createClient } from "@/lib/supabase/server";

type SettingsDb = {
  enabled: boolean;
  contact_name: string | null;
  contact_phone: string | null;
  escalation_delay_minutes: number;
  consent_confirmed_at: string | null;
  enabled_at: string | null;
  timezone: string;
};

const COLUMNS =
  "enabled, contact_name, contact_phone, escalation_delay_minutes, consent_confirmed_at, enabled_at, timezone";

function present(row: SettingsDb | null) {
  return {
    enabled: row?.enabled ?? false,
    contactName: row?.contact_name ?? "",
    contactPhone: row?.contact_phone ?? "",
    escalationDelayMinutes:
      row?.escalation_delay_minutes ?? DEFAULT_ESCALATION_DELAY_MINUTES,
    consentConfirmed: Boolean(row?.consent_confirmed_at),
  };
}

export async function GET() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("reliable_contact_settings")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Reliable Contact settings load failed:", error.message);
    return NextResponse.json(
      { error: "Couldn't load your Reliable Contact settings." },
      { status: 500 },
    );
  }

  return NextResponse.json({ settings: present(data as SettingsDb | null) });
}

export async function PUT(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }

  let body: Record<string, unknown>;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (typeof body.enabled !== "boolean") {
    return NextResponse.json(
      { error: "Choose whether Reliable Contact is on or off." },
      { status: 400 },
    );
  }

  const enabled = body.enabled;

  if (!isValidEscalationDelay(body.escalationDelayMinutes)) {
    return NextResponse.json(
      { error: "Choose one of the available delay options." },
      { status: 400 },
    );
  }

  const delay = body.escalationDelayMinutes as number;

  let contactName: string | null = null;

  if (body.contactName !== undefined && body.contactName !== null) {
    if (typeof body.contactName !== "string") {
      return NextResponse.json({ error: "Invalid contact name." }, { status: 400 });
    }

    contactName = body.contactName.trim().replace(/\s+/g, " ") || null;

    if (contactName && contactName.length > 80) {
      return NextResponse.json(
        { error: "The contact name can be at most 80 characters." },
        { status: 400 },
      );
    }
  }

  const rawPhone =
    typeof body.contactPhone === "string" ? body.contactPhone.trim() : "";

  let contactPhone: string | null = null;

  if (rawPhone) {
    const result = normalizePhone(rawPhone);

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, field: "contactPhone" },
        { status: 400 },
      );
    }

    contactPhone = result.e164;
  } else if (enabled) {
    return NextResponse.json(
      {
        error: "Enter your contact's phone number to turn this on.",
        field: "contactPhone",
      },
      { status: 400 },
    );
  }

  const { data: existing, error: loadError } = await supabase
    .from("reliable_contact_settings")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .maybeSingle();

  if (loadError) {
    console.error("Reliable Contact settings load failed:", loadError.message);
    return NextResponse.json(
      { error: "Couldn't save your settings. Please try again." },
      { status: 500 },
    );
  }

  const previous = existing as SettingsDb | null;
  const now = new Date().toISOString();

  // Consent belongs to a specific person. Keep it only while the number is unchanged.
  const samePerson = previous?.contact_phone === contactPhone;
const consentConfirmed = body.consentConfirmed === true;

const consentAt = consentConfirmed
  ? samePerson && previous?.consent_confirmed_at
    ? previous.consent_confirmed_at
    : now
  : null;

  if (enabled && !consentAt) {
    return NextResponse.json(
      {
        error:
          "Please confirm that your contact has agreed to receive these messages.",
        field: "consent",
      },
      { status: 400 },
    );
  }

  const row = {
    user_id: user.id,
    enabled,
    contact_name: contactName,
    contact_phone: contactPhone,
    escalation_delay_minutes: delay,
    timezone: previous?.timezone ?? DEFAULT_TIMEZONE,
    consent_confirmed_at: consentAt,
    // Doses scheduled before this moment are never escalated.
    enabled_at: enabled ? (previous?.enabled ? previous.enabled_at ?? now : now) : null,
  };

  const { data, error } = await supabase
    .from("reliable_contact_settings")
    .upsert(row, { onConflict: "user_id" })
    .select(COLUMNS)
    .single();

  if (error) {
    console.error("Reliable Contact settings save failed:", error.message);
    return NextResponse.json(
      { error: "Couldn't save your settings. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ settings: present(data as SettingsDb) });
}
