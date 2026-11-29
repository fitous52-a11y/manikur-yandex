import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ApiError,
  apiMasterCreate,
  apiMasterDelete,
  apiMasterList,
  apiMasterSaveServices,
  apiMasterSaveSettings,
  apiMasterUpdate,
  fetchBootstrap,
  fetchSlots,
  type Bootstrap,
} from "../lib/api";
import {
  dateStr,
  formatDateRu,
  formatPrice,
  isWorkDay,
  markPastSlots,
  toHHMM,
  toMin,
  todayStr,
  type Appointment,
  type Service,
  type Settings,
} from "../lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const WEEKDAYS = [
  { d: 1, label: "Пн" },
  { d: 2, label: "Вт" },
  { d: 3, label: "Ср" },
  { d: 4, label: "Чт" },
  { d: 5, label: "Пт" },
  { d: 6, label: "Сб" },
  { d: 0, label: "Вс" },
];

const SESSION_KEY = "manicure.master-pin";

export default function MasterPage() {
  const [pin, setPin] = useState<string | null>(() => sessionStorage.getItem(SESSION_KEY));
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinChecking, setPinChecking] = useState(false);

  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [dataError, setDataError] = useState(false);

  const [tab, setTab] = useState<"schedule" | "services" | "settings">("schedule");
  const [dayOffset, setDayOffset] = useState(0);
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });

  const viewDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    return dateStr(d);
  }, [dayOffset]);

  // Range covering the visible calendar month
  const range = useMemo(() => {
    const y = calMonth.getFullYear();
    const m = calMonth.getMonth();
    return { from: dateStr(new Date(y, m, 1)), to: dateStr(new Date(y, m + 1, 0)) };
  }, [calMonth]);

  const reload = useCallback(() => {
    if (!pin) return;
    Promise.all([fetchBootstrap(), apiMasterList(pin, range.from, range.to)])
      .then(([b, list]) => {
        setBootstrap(b);
        setAppointments(list);
        setDataError(false);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          sessionStorage.removeItem(SESSION_KEY);
          setPin(null);
        } else {
          setDataError(true);
        }
      });
  }, [pin, range]);

  useEffect(() => {
    reload();
  }, [reload]);

  const settings = bootstrap?.settings ?? null;
  const services = bootstrap?.services ?? [];

  const dayAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.date === viewDate && a.status !== "cancelled")
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, viewDate]
  );

  const upcomingCount = useMemo(
    () => appointments.filter((a) => a.status === "confirmed" && !a.blocked && a.date >= todayStr()).length,
    [appointments]
  );

  const countsByDate = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of appointments) {
      if (a.status === "cancelled" || a.blocked) continue;
      m[a.date] = (m[a.date] ?? 0) + 1;
    }
    return m;
  }, [appointments]);

  const calCells = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const first = new Date(year, month, 1);
    const pad = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < pad; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return { cells, year, month };
  }, [calMonth]);

  function shiftMonth(delta: number) {
    setCalMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
  }

  function selectCalendarDay(day: number) {
    const target = new Date(calCells.year, calCells.month, day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);
    setDayOffset(Math.round((target.getTime() - today.getTime()) / 86400000));
  }

  // --- Appointment editor dialog state ---
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [fServiceId, setFServiceId] = useState("");
  const [fDate, setFDate] = useState("");
  const [fTime, setFTime] = useState("");
  const [fName, setFName] = useState("");
  const [fPhone, setFPhone] = useState("");
  const [fNote, setFNote] = useState("");
  const [fBlocked, setFBlocked] = useState(false);
  const [fError, setFError] = useState("");
  const [fBusy, setFBusy] = useState(false);
  const [editorSlots, setEditorSlots] = useState<{ time: string; free: boolean; past: boolean }[]>([]);
  const [editorSlotsLoading, setEditorSlotsLoading] = useState(false);
  const [editorSlotsError, setEditorSlotsError] = useState(false);

  const editorService = services.find((s) => s.id === fServiceId) ?? null;

  // Load slots for the editor from the server
  useEffect(() => {
    if (!editorOpen || !fDate || !editorService) {
      setEditorSlots([]);
      setEditorSlotsLoading(false);
      setEditorSlotsError(false);
      return;
    }
    let cancelled = false;
    setEditorSlotsLoading(true);
    setEditorSlotsError(false);
    fetchSlots(fDate, editorService.durationMin)
      .then((s) => {
        if (!cancelled) setEditorSlots(markPastSlots(fDate, s));
      })
      .catch(() => {
        if (!cancelled) {
          setEditorSlots([]);
          setEditorSlotsError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setEditorSlotsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editorOpen, fDate, editorService]);

  function openAdd() {
    setEditing(null);
    setFServiceId(services[0]?.id ?? "");
    setFDate(viewDate);
    setFTime("");
    setFName("");
    setFPhone("");
    setFNote("");
    setFBlocked(false);
    setFError("");
    setEditorOpen(true);
  }

  function openEdit(a: Appointment) {
    setEditing(a);
    setFServiceId(a.serviceId);
    setFDate(a.date);
    setFTime(a.time);
    setFName(a.clientName);
    setFPhone(a.clientPhone);
    setFNote(a.note);
    setFBlocked(!!a.blocked);
    setFError("");
    setEditorOpen(true);
  }

  function openBlock() {
    setEditing(null);
    setFServiceId(services[0]?.id ?? "");
    setFDate(viewDate);
    setFTime("");
    setFName("");
    setFPhone("");
    setFNote("");
    setFBlocked(true);
    setFError("");
    setEditorOpen(true);
  }

  async function saveEditor() {
    if (!pin) return;
    setFError("");
    const svc = services.find((s) => s.id === fServiceId);
    if (!svc) {
      setFError("Выберите услугу.");
      return;
    }
    if (!fDate) {
      setFError("Выберите дату.");
      return;
    }
    if (!fTime) {
      setFError("Выберите время.");
      return;
    }
    if (!fBlocked && fName.trim().length < 2) {
      setFError("Укажите имя клиента.");
      return;
    }
    setFBusy(true);
    try {
      if (editing) {
        await apiMasterUpdate(pin, editing.id, {
          date: fDate,
          time: fTime,
          serviceId: svc.id,
          clientName: fBlocked ? "—" : fName.trim(),
          clientPhone: fBlocked ? "" : fPhone.trim(),
          note: fNote.trim(),
          blocked: fBlocked,
        });
      } else {
        await apiMasterCreate(pin, {
          date: fDate,
          time: fTime,
          serviceId: svc.id,
          clientName: fBlocked ? "—" : fName.trim(),
          clientPhone: fBlocked ? "" : fPhone.trim(),
          note: fNote.trim(),
          blocked: fBlocked,
        });
      }
      setEditorOpen(false);
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setFError("Это время уже занято. Выберите другое.");
      } else if (e instanceof ApiError && e.code === "schedule") {
        setFError("Время не входит в рабочее расписание.");
      } else if (e instanceof ApiError && e.code === "input") {
        setFError("Проверьте дату, имя, телефон и комментарий.");
      } else {
        setFError("Не удалось сохранить. Попробуйте ещё раз.");
      }
    } finally {
      setFBusy(false);
    }
  }

  async function removeAppointment(a: Appointment) {
    if (!pin || !window.confirm("Удалить эту запись?")) return;
    try {
      await apiMasterDelete(pin, a.id);
      reload();
    } catch {
      /* keep list as is */
    }
  }

  async function markDone(a: Appointment) {
    if (!pin) return;
    try {
      await apiMasterUpdate(pin, a.id, { status: "done" });
      reload();
    } catch {
      /* ignore */
    }
  }

  // --- Services editor ---
  const [svcDraft, setSvcDraft] = useState<Service[]>([]);
  const [svcMsg, setSvcMsg] = useState("");
  useEffect(() => {
    if (tab === "services" && bootstrap) setSvcDraft(bootstrap.services);
    if (tab === "settings" && bootstrap)
      setStDraft({ ...(bootstrap.settings as Settings), pin: pin ?? "" });
    setSvcMsg("");
    setStMsg("");
  }, [tab, bootstrap, pin]);

  async function saveServicesDraft() {
    if (!pin) return;
    const clean = svcDraft.map((s) => ({ ...s, name: s.name.trim() }));
    if (!clean.length) {
      setSvcMsg("Добавьте хотя бы одну услугу.");
      return;
    }
    if (clean.some((s) => !s.name || s.name.length > 120 || !Number.isInteger(s.durationMin) || s.durationMin < 5 || s.durationMin > 600 || !Number.isInteger(s.price) || s.price < 0 || s.price > 1000000)) {
      setSvcMsg("Укажите название, длительность 5–600 минут и целую цену от 0 до 1 000 000 ₽.");
      return;
    }
    try {
      await apiMasterSaveServices(pin, clean);
      setSvcMsg("Сохранено.");
      reload();
    } catch {
      setSvcMsg("Не удалось сохранить. Попробуйте ещё раз.");
    }
  }

  // --- Settings editor ---
  const [stDraft, setStDraft] = useState<Settings | null>(null);
  const [stMsg, setStMsg] = useState("");

  async function saveSettingsDraft() {
    if (!pin || !stDraft) return;
    if (toMin(stDraft.workStart) >= toMin(stDraft.workEnd)) {
      setStMsg("Начало рабочего дня должно быть раньше конца.");
      return;
    }
    if (stDraft.workDays.length === 0) {
      setStMsg("Выберите хотя бы один рабочий день.");
      return;
    }
    if (stDraft.masterName.trim().length === 0 || stDraft.masterName.length > 100 || stDraft.masterTitle.length > 160) {
      setStMsg("Проверьте имя мастера и описание (до 100 и 160 символов).");
      return;
    }
    if (!Number.isInteger(stDraft.slotStepMin) || stDraft.slotStepMin < 5 || stDraft.slotStepMin > 240 || !Number.isInteger(stDraft.bookingDaysAhead) || stDraft.bookingDaysAhead < 1 || stDraft.bookingDaysAhead > 365) {
      setStMsg("Некорректный шаг времени или срок записи.");
      return;
    }
    if (!/^\d{6,8}$/.test(stDraft.pin)) {
      setStMsg("PIN — 6–8 цифр.");
      return;
    }
    try {
      await apiMasterSaveSettings(pin, stDraft);
      sessionStorage.setItem(SESSION_KEY, stDraft.pin);
      setPin(stDraft.pin);
      setStMsg("Сохранено.");
    } catch {
      setStMsg("Не удалось сохранить. Попробуйте ещё раз.");
    }
  }

  function tryLogin() {
    setPinChecking(true);
    setPinError("");
    apiMasterList(pinInput, todayStr(), todayStr())
      .then(() => {
        sessionStorage.setItem(SESSION_KEY, pinInput);
        setPin(pinInput);
      })
      .catch((e) => setPinError(e instanceof ApiError && e.status === 401 ? "Неверный PIN-код." : "Не удалось проверить PIN. Проверьте подключение и попробуйте снова."))
      .finally(() => setPinChecking(false));
  }

  // ---------- PIN gate ----------
  if (!pin) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8">
          <p className="font-display text-2xl">Кабинет мастера</p>
          <p className="mt-2 text-sm text-muted-foreground">Введите PIN-код для входа.</p>
          <Input
            type="password"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              setPinError("");
            }}
            onKeyDown={(e) => e.key === "Enter" && tryLogin()}
            placeholder="••••••"
            className="mt-6 h-12 text-center text-lg tracking-widest"
            autoFocus
          />
          {pinError && <p className="mt-2 text-sm text-destructive">{pinError}</p>}
          <Button className="mt-4 h-12 w-full cursor-pointer" disabled={pinChecking} onClick={tryLogin}>
            {pinChecking ? "Проверяю…" : "Войти"}
          </Button>
          <a href="#/" className="mt-4 block text-center text-sm text-muted-foreground hover:text-foreground">
            ← На страницу записи
          </a>
        </div>
      </div>
    );
  }

  if (dataError && !bootstrap) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="text-center">
          <p className="font-display text-2xl">Не удалось загрузить данные</p>
          <Button className="mt-6 cursor-pointer" onClick={reload}>
            Попробовать снова
          </Button>
        </div>
      </div>
    );
  }

  if (!bootstrap || !settings) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <p className="text-muted-foreground">Загрузка…</p>
      </div>
    );
  }

  // ---------- Master dashboard ----------
  const isWork = isWorkDay(viewDate, settings);
  const todayStr_ = todayStr();

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border/60 bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="min-w-0">
            <p className="font-display text-xl leading-tight">Кабинет мастера</p>
            <p className="text-sm text-muted-foreground">
              {settings.masterName} · ближайших записей: {upcomingCount}
            </p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <nav className="flex min-w-0 flex-1 justify-between gap-1 rounded-full border border-border p-1 sm:flex-none">
              {(
                [
                  ["schedule", "Расписание"],
                  ["services", "Услуги"],
                  ["settings", "Настройки"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`rounded-full px-2 py-1.5 text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:px-4 sm:text-sm ${
                    tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <button
              onClick={() => {
                sessionStorage.removeItem(SESSION_KEY);
                setPin(null);
                setPinInput("");
              }}
              className="shrink-0 rounded-full px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground cursor-pointer sm:px-3"
            >
              Выйти
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6">
        {tab === "schedule" && (
          <section>
            {/* Month calendar with appointment counts */}
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => shiftMonth(-1)}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  aria-label="Предыдущий месяц"
                >
                  ←
                </button>
                <p className="font-display text-lg">
                  {(() => {
                    const m = calMonth.toLocaleDateString("ru-RU", { month: "long" });
                    return m.charAt(0).toUpperCase() + m.slice(1) + " " + calMonth.getFullYear();
                  })()}
                </p>
                <button
                  onClick={() => shiftMonth(1)}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  aria-label="Следующий месяц"
                >
                  →
                </button>
              </div>
              <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => (
                  <span key={d} className="py-1">{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {calCells.cells.map((day, i) => {
                  if (day === null) return <span key={`pad-${i}`} />;
                  const iso = dateStr(new Date(calCells.year, calCells.month, day));
                  const count = countsByDate[iso] ?? 0;
                  const selected = iso === viewDate;
                  const isToday = iso === todayStr();
                  const workDay = isWorkDay(iso, settings);
                  return (
                    <button
                      key={iso}
                      onClick={() => selectCalendarDay(day)}
                      className={`relative flex h-12 flex-col items-center justify-center rounded-lg border text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : isToday
                          ? "border-primary/60 bg-card hover:border-primary"
                          : "border-transparent hover:border-border hover:bg-muted/50"
                      } ${workDay ? "" : "opacity-40"}`}
                    >
                      <span className="font-medium leading-none">{day}</span>
                      {count > 0 && (
                        <span
                          className={`mt-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none ${
                            selected ? "bg-primary-foreground/25 text-primary-foreground" : "bg-primary/15 text-primary"
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Day navigator */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-2">
                <Button variant="outline" onClick={() => setDayOffset((o) => o - 1)} className="cursor-pointer">
                  ←
                </Button>
                <div className="min-w-0 flex-1 text-center">
                  <p className="font-display text-lg leading-tight capitalize">{formatDateRu(viewDate)}</p>
                  <p className="text-xs text-muted-foreground">
                    {isWork ? `${settings.workStart}–${settings.workEnd}` : "выходной день"}
                    {viewDate === todayStr_ ? " · сегодня" : ""}
                  </p>
                </div>
                <Button variant="outline" onClick={() => setDayOffset((o) => o + 1)} className="cursor-pointer">
                  →
                </Button>
                <Button variant="ghost" onClick={() => setDayOffset(0)} className="cursor-pointer text-sm">
                  Сегодня
                </Button>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={openBlock} className="cursor-pointer">
                  Закрыть время
                </Button>
                <Button onClick={openAdd} className="cursor-pointer">
                  + Добавить запись
                </Button>
              </div>
            </div>

            {/* Day list */}
            <div className="mt-6 space-y-3">
              {dayAppointments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">
                  На этот день записей нет.
                </p>
              ) : (
                dayAppointments.map((a) => (
                  <div
                    key={a.id}
                    className={`flex flex-wrap items-center gap-4 rounded-xl border p-4 ${
                      a.blocked ? "border-dashed border-border bg-muted/40" : "border-border bg-card"
                    }`}
                  >
                    <div className="w-24">
                      <p className="font-display text-xl leading-none">{a.time}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        до {toHHMM(toMin(a.time) + a.durationMin)}
                      </p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {a.blocked ? "Закрытое время" : a.serviceName}
                        {a.status === "done" && (
                          <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                            завершено
                          </span>
                        )}
                      </p>
                      {!a.blocked && (
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {a.clientName}
                          {a.clientPhone ? ` · ${a.clientPhone}` : ""}
                        </p>
                      )}
                      {a.note && <p className="mt-0.5 text-sm italic text-muted-foreground">{a.note}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!a.blocked && a.status === "confirmed" && (
                        <Button variant="outline" size="sm" onClick={() => markDone(a)} className="cursor-pointer">
                          Завершить
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => openEdit(a)} className="cursor-pointer">
                        Изменить
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => removeAppointment(a)}
                        className="cursor-pointer text-destructive border-destructive/40 hover:bg-destructive/10"
                      >
                        Удалить
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {tab === "services" && (
          <section>
            <h1 className="font-display text-2xl">Услуги и цены</h1>
            <div className="mt-6 hidden grid-cols-[minmax(0,1fr)_96px_110px_40px] items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid">
              <span className="pl-3">Название</span>
              <span className="text-center">Время, мин</span>
              <span className="text-center">Цена, ₽</span>
              <span />
            </div>
            <div className="mt-2 space-y-3">
              {svcDraft.map((s, i) => (
                <div key={s.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_40px] items-end gap-2 rounded-xl border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_96px_110px_40px] sm:items-center sm:border-0 sm:bg-transparent sm:p-0">
                  <div className="col-span-3 min-w-0 sm:col-span-1">
                    <span className="mb-1 block text-xs text-muted-foreground sm:hidden">Название услуги</span>
                    <Input
                      value={s.name}
                      onChange={(e) =>
                        setSvcDraft((d) => d.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
                      }
                      placeholder="Название услуги"
                      className="h-11"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="mb-1 block text-xs text-muted-foreground sm:hidden">Минуты</span>
                    <Input
                      type="number"
                      min={5}
                      step={5}
                      value={s.durationMin}
                      onChange={(e) =>
                        setSvcDraft((d) =>
                          d.map((x, j) => (j === i ? { ...x, durationMin: Number(e.target.value) } : x))
                        )
                      }
                      title="Длительность, мин"
                      className="h-11"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="mb-1 block text-xs text-muted-foreground sm:hidden">Цена, ₽</span>
                    <Input
                      type="number"
                      min={0}
                      step={50}
                      value={s.price}
                      onChange={(e) =>
                        setSvcDraft((d) =>
                          d.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x))
                        )
                      }
                      title="Цена, ₽"
                      className="h-11"
                    />
                  </div>
                  <button
                    onClick={() => setSvcDraft((d) => d.filter((_, j) => j !== i))}
                    className="flex h-11 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    title="Удалить услугу"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  setSvcDraft((d) => [...d, { id: "svc-" + Date.now().toString(36), name: "", durationMin: 60, price: 1000 }])
                }
                className="cursor-pointer"
              >
                + Добавить услугу
              </Button>
              <Button onClick={saveServicesDraft} className="cursor-pointer">
                Сохранить
              </Button>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              Для каждой услуги укажите название, длительность и цену.
            </p>
            {svcMsg && <p className="mt-2 text-sm text-muted-foreground">{svcMsg}</p>}
          </section>
        )}

        {tab === "settings" && stDraft && (
          <section className="max-w-lg">
            <h1 className="font-display text-2xl">Настройки</h1>
            <div className="mt-6 space-y-5">
              <div>
                <Label htmlFor="mname">Имя мастера</Label>
                <Input
                  id="mname"
                  value={stDraft.masterName}
                  onChange={(e) => setStDraft((s) => s && { ...s, masterName: e.target.value })}
                  className="mt-1.5 h-11"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="wstart">Начало рабочего дня</Label>
                  <Input
                    id="wstart"
                    type="time"
                    value={stDraft.workStart}
                    onChange={(e) => setStDraft((s) => s && { ...s, workStart: e.target.value })}
                    className="mt-1.5 h-11"
                  />
                </div>
                <div>
                  <Label htmlFor="wend">Конец рабочего дня</Label>
                  <Input
                    id="wend"
                    type="time"
                    value={stDraft.workEnd}
                    onChange={(e) => setStDraft((s) => s && { ...s, workEnd: e.target.value })}
                    className="mt-1.5 h-11"
                  />
                </div>
              </div>
              <div>
                <Label>Рабочие дни</Label>
                <div className="mt-2 grid grid-cols-7 gap-1 sm:flex sm:gap-2">
                  {WEEKDAYS.map(({ d, label }) => {
                    const on = stDraft.workDays.includes(d);
                    return (
                      <button
                        key={d}
                        onClick={() =>
                          setStDraft((s) =>
                            s && {
                              ...s,
                              workDays: on ? s.workDays.filter((x) => x !== d) : [...s.workDays, d],
                            }
                          )
                        }
                        className={`h-10 w-full rounded-lg border text-xs font-medium transition-colors cursor-pointer sm:h-11 sm:w-11 sm:text-sm ${
                          on
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground hover:border-primary/50"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <Label htmlFor="pin">PIN-код входа (6–8 цифр)</Label>
                <Input
                  id="pin"
                  value={stDraft.pin}
                  onChange={(e) =>
                    setStDraft((s) => s && { ...s, pin: e.target.value.replace(/\D/g, "") })
                  }
                  inputMode="numeric"
                  className="mt-1.5 h-11 w-40"
                />
              </div>
              <Button onClick={saveSettingsDraft} className="cursor-pointer">
                Сохранить настройки
              </Button>
              {stMsg && <p className="text-sm text-muted-foreground">{stMsg}</p>}
            </div>
          </section>
        )}
      </main>

      {/* Appointment editor modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 pb-[env(safe-area-inset-bottom)] sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorOpen(false);
          }}
          onKeyDown={(e) => e.key === "Escape" && setEditorOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card p-6 sm:rounded-2xl border border-border">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl">
                {fBlocked ? "Закрыть время" : editing ? "Изменить запись" : "Новая запись"}
              </h2>
              <button
                onClick={() => setEditorOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
                aria-label="Закрыть"
              >
                ✕
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <Label htmlFor="e-date">Дата</Label>
                <Input
                  id="e-date"
                  type="date"
                  value={fDate}
                  onChange={(e) => {
                    setFDate(e.target.value);
                    setFTime("");
                  }}
                  className="mt-1.5 h-11"
                />
              </div>
              {!fBlocked && (
                <div>
                  <Label htmlFor="e-svc">Услуга</Label>
                  <select
                    id="e-svc"
                    value={fServiceId}
                    onChange={(e) => {
                      setFServiceId(e.target.value);
                      setFTime("");
                    }}
                    className="mt-1.5 h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.durationMin} мин · {formatPrice(s.price)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {fBlocked && (
                <div>
                  <Label htmlFor="e-dur">Длительность блокировки</Label>
                  <select
                    id="e-dur"
                    value={fServiceId}
                    onChange={(e) => {
                      setFServiceId(e.target.value);
                      setFTime("");
                    }}
                    className="mt-1.5 h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.durationMin} мин
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {fDate && editorService && (
                <div>
                  <Label>Время</Label>
                  {editorSlotsLoading ? (
                    <p className="mt-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">Загружаю свободное время…</p>
                  ) : editorSlotsError ? (
                    <p className="mt-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Не удалось загрузить время. Измените дату или откройте окно заново.</p>
                  ) : editorSlots.length === 0 ? (
                    <p className="mt-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">Свободного времени на эту дату нет.</p>
                  ) : (
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      {editorSlots.map((s) => {
                        const active = fTime === s.time;
                        const isOwnSlot = editing && editing.date === fDate && editing.time === s.time;
                        const available = s.free || isOwnSlot;
                        return (
                          <button
                            key={s.time}
                            disabled={!available}
                            onClick={() => setFTime(s.time)}
                            className={`h-10 rounded-lg border text-sm font-medium transition-colors cursor-pointer disabled:cursor-not-allowed ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : available
                                ? "border-border hover:border-primary hover:text-primary"
                                : "border-transparent bg-muted/50 text-muted-foreground/40 line-through"
                            }`}
                          >
                            {s.time}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {!fBlocked && (
                <>
                  <div>
                    <Label htmlFor="e-name">Имя клиента</Label>
                    <Input
                      id="e-name"
                      value={fName}
                      onChange={(e) => setFName(e.target.value)}
                      className="mt-1.5 h-11"
                    />
                  </div>
                  <div>
                    <Label htmlFor="e-phone">Телефон</Label>
                    <Input
                      id="e-phone"
                      value={fPhone}
                      onChange={(e) => setFPhone(e.target.value)}
                      inputMode="tel"
                      className="mt-1.5 h-11"
                    />
                  </div>
                </>
              )}
              <div>
                <Label htmlFor="e-note">{fBlocked ? "Причина (необязательно)" : "Комментарий"}</Label>
                <Input
                  id="e-note"
                  value={fNote}
                  onChange={(e) => setFNote(e.target.value)}
                  className="mt-1.5 h-11"
                />
              </div>
              {fError && (
                <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{fError}</p>
              )}
              <div className="flex gap-2 pt-1">
                <Button variant="outline" onClick={() => setEditorOpen(false)} className="flex-1 cursor-pointer">
                  Отмена
                </Button>
                <Button onClick={saveEditor} disabled={fBusy} className="flex-1 cursor-pointer">
                  {fBusy ? "Сохраняю…" : editing ? "Сохранить" : fBlocked ? "Закрыть" : "Добавить"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
