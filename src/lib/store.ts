// Shared types and time helpers. Data now lives on the backend (see ./api.ts).

export interface Service {
  id: string;
  name: string;
  durationMin: number;
  price: number;
}

export interface Appointment {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  durationMin: number;
  serviceId: string;
  serviceName: string;
  clientName: string;
  clientPhone: string;
  note: string;
  status: "confirmed" | "done" | "cancelled";
  createdAt: number;
  blocked?: boolean; // master-blocked slot (no client)
}

export interface Settings {
  masterName: string;
  masterTitle: string;
  pin: string;
  workStart: string; // HH:MM
  workEnd: string; // HH:MM
  slotStepMin: number;
  workDays: number[]; // 0=Sun ... 6=Sat
  bookingDaysAhead: number;
}

// ---- Time helpers ----
export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
export function toHHMM(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
export function todayStr(): string {
  return dateStr(new Date());
}
export function dateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isWorkDay(dateISO: string, s: { workDays: number[] }): boolean {
  const d = new Date(dateISO + "T12:00:00");
  return s.workDays.includes(d.getDay());
}

/** Bookable dates for clients: from today, N days ahead, work days only. */
export function bookableDates(s: { workDays: number[]; bookingDaysAhead: number }): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < s.bookingDaysAhead; i++) {
    const iso = dateStr(d);
    if (isWorkDay(iso, s)) out.push(iso);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function formatDateRu(dateISO: string): string {
  const d = new Date(dateISO + "T12:00:00");
  return d.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
}

export function normalizePhone(p: string): string {
  return p.replace(/[^\d+]/g, "");
}

export function formatPrice(n: number): string {
  return `${n.toLocaleString("ru-RU")} ₽`;
}

/** Mark slots in the past for today as unavailable (server returns raw availability). */
export function markPastSlots<T extends { time: string; free: boolean }>(
  dateISO: string,
  slots: T[]
): (T & { past: boolean })[] {
  const isToday = dateISO === todayStr();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return slots.map((s) => {
    const past = isToday && toMin(s.time) <= nowMin;
    return { ...s, past, free: s.free && !past };
  });
}
