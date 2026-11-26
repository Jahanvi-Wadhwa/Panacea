import type {
  AlertPatch,
  AlertRow,
  EscalationStore,
  MedicineEligibility,
  ScheduleInfo,
  Settings,
} from "./processor";
import type {
  FindSentOutcome,
  MessageState,
  SendOutcome,
  SmsProvider,
} from "./textbee";

/** In-memory EscalationStore with the same uniqueness and optimistic-locking rules as the database. */
export class FakeStore implements EscalationStore {
  settings = new Map<string, Settings>();
  schedules: ScheduleInfo[] = [];
  doseLogs = new Map<string, string>();
  names = new Map<string, string>();
  medicines = new Map<string, string>();
  medicineEligibility = new Map<string, MedicineEligibility>();
  alerts: AlertRow[] = [];
  private version = 0;
  private nextId = 1;

  /** Runs right after an alert is claimed, before it is sent. */
  afterClaim: (() => void) | null = null;

  setDose(
    userId: string,
    scheduleId: string,
    scheduledTime: string,
    status: string,
  ) {
    this.doseLogs.set(`${userId}|${scheduleId}|${scheduledTime}`, status);
  }

  private bump(): string {
    this.version += 1;
    return `v${this.version}`;
  }

  async listEnabledSettings() {
    return [...this.settings.values()].filter((item) => item.enabled);
  }

  async getSettings(userId: string) {
    return this.settings.get(userId) ?? null;
  }

  async listSchedules(userIds: string[]) {
    return this.schedules.filter((item) => userIds.includes(item.userId));
  }

  async getDoseStatus(
    userId: string,
    scheduleId: string,
    scheduledTime: string,
  ) {
    return (
      this.doseLogs.get(`${userId}|${scheduleId}|${scheduledTime}`) ?? null
    );
  }

  async getUserName(userId: string) {
    return this.names.get(userId) ?? null;
  }

  async getMedicineEligibility(
    medicineId: string | null,
  ): Promise<MedicineEligibility | null> {
    if (!medicineId) return null;

    return (
      this.medicineEligibility.get(medicineId) ?? {
        status: "active",
        expiryDate: null,
        deletedAt: null,
      }
    );
  }

  async getMedicineName(medicineId: string | null) {
    return medicineId ? (this.medicines.get(medicineId) ?? null) : null;
  }

  async claimAlert(input: {
    userId: string;
    scheduleId: string;
    medicineId: string;
    scheduledTime: string;
    escalationDeadline: string;
    contactPhone: string;
  }) {
    const exists = this.alerts.some(
      (item) =>
        item.scheduleId === input.scheduleId &&
        item.scheduledTime === input.scheduledTime,
    );

    if (exists) return null;

    const alert: AlertRow = {
      id: `alert-${this.nextId++}`,
      userId: input.userId,
      scheduleId: input.scheduleId,
      medicineId: input.medicineId,
      scheduledTime: input.scheduledTime,
      escalationDeadline: input.escalationDeadline,
      contactPhone: input.contactPhone,
      status: "pending",
      attemptCount: 0,
      lastAttemptAt: null,
      nextAttemptAt: null,
      ambiguous: false,
      providerMessageId: null,
      updatedAt: this.bump(),
    };

    this.alerts.push(alert);
    this.afterClaim?.();

    return { ...alert };
  }

  private apply(alert: AlertRow, patch: AlertPatch) {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) {
        // Columns AlertRow does not model (error_*, sent_at) are kept on the same object for assertions.
        (alert as unknown as Record<string, unknown>)[key] = value;
      }
    }

    alert.updatedAt = this.bump();
  }

  async takeForAttempt(alert: AlertRow, patch: AlertPatch) {
    const current = this.alerts.find((item) => item.id === alert.id);

    if (
      !current ||
      current.status !== alert.status ||
      current.updatedAt !== alert.updatedAt
    ) {
      return null;
    }

    this.apply(current, patch);

    return { ...current };
  }

  async updateAlert(id: string, patch: AlertPatch) {
    const current = this.alerts.find((item) => item.id === id);

    if (current) this.apply(current, patch);
  }

  async listDueForRetry(now: Date, staleBefore: Date) {
    return this.alerts
      .filter(
        (item) =>
          (item.status === "retry" &&
            item.nextAttemptAt !== null &&
            new Date(item.nextAttemptAt) <= now) ||
          (item.status === "pending" &&
            item.lastAttemptAt !== null &&
            new Date(item.lastAttemptAt) < staleBefore),
      )
      .map((item) => ({ ...item }));
  }

  async listInFlight() {
    return this.alerts
      .filter(
        (item) =>
          (item.status === "queued" || item.status === "sent") &&
          item.providerMessageId,
      )
      .map((item) => ({ ...item }));
  }

  get alertDetails() {
    return this.alerts as (AlertRow & {
      errorCode?: string | null;
      errorMessage?: string | null;
      deliveredAt?: string | null;
    })[];
  }
}

/** Scriptable stand-in for TextBee. Never touches the network. */
export class FakeSms implements SmsProvider {
  sent: { to: string; message: string }[] = [];

  /** Outcomes consumed in order; when empty, every send is accepted. */
  script: SendOutcome[] = [];

  /** Simulated result of looking up a previously attempted SMS. */
  existing: FindSentOutcome | null = { kind: "not_found" };

  states = new Map<string, MessageState>();
  findCalls = 0;

  async send(input: { to: string; message: string }): Promise<SendOutcome> {
    this.sent.push(input);

    return (
      this.script.shift() ?? {
        kind: "accepted",
        messageId: `batch-${this.sent.length}`,
      }
    );
  }

  async findSent(): Promise<FindSentOutcome> {
    this.findCalls += 1;

    // Null in a test means TextBee confirmed that no matching SMS exists.
    return this.existing ?? { kind: "not_found" };
  }

  async getState(messageId: string) {
    return this.states.get(messageId) ?? null;
  }
}