import { useEffect, useMemo, useState } from "react";
import {
  ApiError,
  apiBookAppointment,
  apiCancelAppointment,
  apiLookupAppointments,
  fetchBootstrap,
  fetchSlots,
  type Bootstrap,
} from "../lib/api";
import {
  bookableDates,
  formatDateRu,
  formatPrice,
  markPastSlots,
  normalizePhone,
  type Appointment,
  type Service,
} from "../lib/store";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PrivacyPolicyDialog } from "@/components/PrivacyPolicy";

type Step = "service" | "datetime" | "contact" | "done";

export default function ClientPage() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetchBootstrap()
      .then(setBootstrap)
      .catch(() => setLoadError(true));
  }, []);

  const [view, setView] = useState<"book" | "my">("book");
  const [step, setStep] = useState<Step>("service");
  const [service, setService] = useState<Service | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Appointment | null>(null);

  const [slots, setSlots] = useState<{ time: string; free: boolean; past: boolean }[] | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState(false);

  // "My bookings" lookup
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupDone, setLookupDone] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [myBookings, setMyBookings] = useState<Appointment[]>([]);

  const settings = bootstrap?.settings ?? null;
  const services = bootstrap?.services ?? [];

  const dates = useMemo(() => (settings ? bookableDates(settings) : []), [settings]);

  // Load slots from the server whenever date/service changes
  useEffect(() => {
    if (!date || !service) {
      setSlots(null);
      setSlotsError(false);
      return;
    }
    let cancelled = false;
    setSlotsLoading(true);
    setSlotsError(false);
    fetchSlots(date, service.durationMin)
      .then((s) => { if (!cancelled) setSlots(markPastSlots(date, s)); })
      .catch(() => { if (!cancelled) { setSlots([]); setSlotsError(true); } })
      .finally(() => { if (!cancelled) setSlotsLoading(false); });
    return () => { cancelled = true; };
  }, [date, service]);

  function reloadSlots() {
    if (!date || !service) return;
    setSlotsLoading(true);
    setSlotsError(false);
    fetchSlots(date, service.durationMin)
      .then((s) => setSlots(markPastSlots(date, s)))
      .catch(() => { setSlots([]); setSlotsError(true); })
      .finally(() => setSlotsLoading(false));
  }

  function reset() {
    setStep("service");
    setService(null);
    setDate(null);
    setTime(null);
    setSlots(null);
    setName("");
    setPhone("");
    setNote("");
    setConsent(false);
    setError("");
    setCreated(null);
  }

  async function submitBooking() {
    if (!service || !date || !time) return;
    setError("");
    if (name.trim().length < 2) {
      setError("Пожалуйста, укажите имя.");
      return;
    }
    const ph = normalizePhone(phone);
    if (ph.replace(/\D/g, "").length < 10) {
      setError("Пожалуйста, укажите корректный номер телефона.");
      return;
    }
    if (!consent) {
      setError("Для записи необходимо согласие на обработку персональных данных.");
      return;
    }
    setBusy(true);
    try {
      const a = await apiBookAppointment({
        date,
        time,
        serviceId: service.id,
        clientName: name.trim(),
        clientPhone: ph,
        note: note.trim(),
      });
      setCreated(a);
      setStep("done");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setError("К сожалению, это время только что заняли. Выберите другое.");
        setTime(null);
        setStep("datetime");
        // refresh slots
        reloadSlots();
      } else if (e instanceof ApiError && e.code === "date") {
        setError("Эта дата уже недоступна для записи. Выберите другую.");
        setStep("datetime");
      } else if (e instanceof ApiError && e.code === "schedule") {
        setError("Это время не подходит под рабочее расписание. Выберите другое.");
        setStep("datetime");
        reloadSlots();
      } else {
        setError("Не удалось отправить запись. Проверьте интернет и попробуйте ещё раз.");
      }
    } finally {
      setBusy(false);
    }
  }

  function findMyBookings() {
    const ph = normalizePhone(lookupPhone);
    if (ph.replace(/\D/g, "").length < 10) {
      setLookupError("Введите корректный номер телефона.");
      setLookupDone(false);
      return;
    }
    setLookupError("");
    setLookupBusy(true);
    apiLookupAppointments(ph)
      .then((list) => {
        setMyBookings(list);
        setLookupDone(true);
      })
      .catch(() => {
        setMyBookings([]);
        setLookupError("Не удалось загрузить записи. Проверьте подключение и попробуйте снова.");
        setLookupDone(false);
      })
      .finally(() => setLookupBusy(false));
  }

  function cancelBooking(a: Appointment) {
    apiCancelAppointment(a.clientPhone, a.id)
      .then(() => findMyBookings())
      .catch(() => setLookupError("Не удалось отменить запись. Попробуйте ещё раз."));
  }

  // ---------- Loading / error states ----------
  if (loadError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="text-center">
          <p className="font-display text-2xl">Не удалось загрузить страницу</p>
          <p className="mt-2 text-muted-foreground">Проверьте подключение к интернету.</p>
          <Button
            className="mt-6 cursor-pointer"
            onClick={() => {
              setLoadError(false);
              fetchBootstrap()
                .then(setBootstrap)
                .catch(() => setLoadError(true));
            }}
          >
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

  const stepIndex = ["service", "datetime", "contact", "done"].indexOf(step);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Header — no master entry visible for clients */}
      <header className="border-b border-border/60 bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="min-w-0">
            <p className="font-display text-xl leading-tight">{settings.masterName}</p>
            <p className="text-sm text-muted-foreground">{settings.masterTitle}</p>
          </div>
          <nav className="flex w-full justify-end gap-1 sm:w-auto sm:gap-2">
            <button
              onClick={() => setView("book")}
              className={`rounded-full px-3 py-2 text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:px-4 ${
                view === "book" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Записаться
            </button>
            <button
              onClick={() => setView("my")}
              className={`rounded-full px-3 py-2 text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring sm:px-4 ${
                view === "my" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Мои записи
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        {view === "my" ? (
          <section className="pt-8">
            <h1 className="font-display text-3xl">Мои записи</h1>
            <p className="mt-2 text-muted-foreground">
              Введите номер телефона, указанный при записи, чтобы увидеть или отменить ближайшие визиты.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Input
                value={lookupPhone}
                onChange={(e) => setLookupPhone(e.target.value)}
                placeholder="+7 (___) ___-__-__"
                inputMode="tel"
                className="h-12 flex-1"
                onKeyDown={(e) => e.key === "Enter" && findMyBookings()}
              />
              <Button onClick={findMyBookings} disabled={lookupBusy} className="h-12 px-6 cursor-pointer">
                {lookupBusy ? "Поиск…" : "Найти"}
              </Button>
            </div>
            {lookupError && <p className="mt-3 text-sm text-destructive" role="alert">{lookupError}</p>}
            {lookupDone && (
              <div className="mt-8 space-y-3">
                {myBookings.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">
                    Активных записей по этому номеру не найдено.
                  </p>
                ) : (
                  myBookings.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
                    >
                      <div>
                        <p className="font-medium">{a.serviceName}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatDateRu(a.date)} · {a.time}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => cancelBooking(a)}
                        className="cursor-pointer text-destructive border-destructive/40 hover:bg-destructive/10"
                      >
                        Отменить
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        ) : step === "done" && created ? (
          <section className="pt-12 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/15 text-primary">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>
            <h1 className="mt-6 font-display text-3xl">Вы записаны!</h1>
            <p className="mt-3 text-lg">
              {formatDateRu(created.date)} в {created.time}
            </p>
            <p className="mt-1 text-muted-foreground">{created.serviceName}</p>
            <div className="mx-auto mt-8 flex max-w-xs flex-col gap-3">
              <Button onClick={() => { reset(); setView("my"); setLookupPhone(phone); }} variant="outline" className="h-12 cursor-pointer">
                Посмотреть мои записи
              </Button>
              <Button onClick={reset} className="h-12 cursor-pointer">
                Записаться ещё раз
              </Button>
            </div>
          </section>
        ) : (
          <section className="pt-8">
            {/* Progress */}
            <ol className="mb-8 flex items-center gap-2 text-xs sm:text-sm">
              {["Услуга", "Дата и время", "Контакты"].map((label, i) => (
                <li key={label} className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs ${
                      i <= stepIndex
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className={i <= stepIndex ? "text-foreground" : "text-muted-foreground"}>{label}</span>
                  {i < 2 && <span className="mx-1 h-px w-6 bg-border sm:w-10" />}
                </li>
              ))}
            </ol>

            {step === "service" && (
              <div>
                <h1 className="font-display text-3xl">Выберите услугу</h1>
                {services.length === 0 ? (
                  <p className="mt-6 rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">
                    Запись временно недоступна. Пожалуйста, свяжитесь с мастером.
                  </p>
                ) : (
                  <div className="mt-6 grid gap-3">
                    {services.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setService(s);
                          setDate(null);
                          setTime(null);
                          setSlots(null);
                          setStep("datetime");
                        }}
                        className="group flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4 text-left transition-all cursor-pointer hover:border-primary/60 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <div>
                          <p className="font-medium group-hover:text-primary transition-colors">{s.name}</p>
                          <p className="mt-0.5 text-sm text-muted-foreground">{s.durationMin} мин</p>
                        </div>
                        <p className="font-display text-lg whitespace-nowrap">{formatPrice(s.price)}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {step === "datetime" && service && (
              <div>
                <button
                  onClick={() => setStep("service")}
                  className="mb-4 text-sm text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  ← Назад к услугам
                </button>
                <h1 className="font-display text-3xl">Дата и время</h1>
                <p className="mt-2 text-muted-foreground">
                  {service.name} · {service.durationMin} мин
                </p>

                <h2 className="mt-8 mb-3 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                  Дата
                </h2>
                {dates.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">
                    Пока нет доступных дат для записи. Попробуйте позже или свяжитесь с мастером.
                  </p>
                ) : (
                  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
                    {dates.map((d) => {
                      const dt = new Date(d + "T12:00:00");
                      const wd = dt.toLocaleDateString("ru-RU", { weekday: "short" });
                      const day = dt.getDate();
                      const month = dt.toLocaleDateString("ru-RU", { month: "short" });
                      const active = date === d;
                      return (
                        <button
                          key={d}
                          onClick={() => {
                            setDate(d);
                            setTime(null);
                          }}
                          className={`flex w-16 shrink-0 flex-col items-center rounded-xl border px-2 py-3 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card hover:border-primary/50"
                          }`}
                        >
                          <span className={`text-xs ${active ? "opacity-80" : "text-muted-foreground"}`}>{wd}</span>
                          <span className="mt-1 text-xl font-semibold leading-none">{day}</span>
                          <span className={`mt-1 text-xs ${active ? "opacity-80" : "text-muted-foreground"}`}>{month}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {date && (
                  <>
                    <h2 className="mt-8 mb-3 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                      Свободное время · {formatDateRu(date)}
                    </h2>
                    {slotsLoading || slots === null ? (
                      <p className="rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">
                        Загружаю свободное время…
                      </p>
                    ) : slotsError ? (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center">
                        <p className="text-muted-foreground">Не удалось загрузить свободное время.</p>
                        <Button variant="outline" onClick={reloadSlots} className="mt-3 cursor-pointer">Попробовать снова</Button>
                      </div>
                    ) : slots.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">
                        В этот день нет доступного времени.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                        {slots.map((s) => (
                          <button
                            key={s.time}
                            disabled={!s.free}
                            onClick={() => {
                              setTime(s.time);
                              setStep("contact");
                            }}
                            className={`h-11 rounded-lg border text-sm font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed ${
                              s.free
                                ? "border-border bg-card hover:border-primary hover:text-primary"
                                : "border-transparent bg-muted/50 text-muted-foreground/40 line-through"
                            }`}
                          >
                            {s.time}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {step === "contact" && service && date && time && (
              <div>
                <button
                  onClick={() => setStep("datetime")}
                  className="mb-4 text-sm text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  ← Назад к выбору времени
                </button>
                <h1 className="font-display text-3xl">Ваши контакты</h1>
                <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
                  {service.name} · {formatDateRu(date)} · {time} · {formatPrice(service.price)}
                </div>
                <div className="mt-6 space-y-4">
                  <div>
                    <Label htmlFor="cname">Имя</Label>
                    <Input
                      id="cname"
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Как к вам обращаться"
                      className="mt-1.5 h-12"
                      autoFocus
                    />
                  </div>
                  <div>
                    <Label htmlFor="cphone">Телефон</Label>
                    <Input
                      id="cphone"
                      maxLength={32}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+7 (___) ___-__-__"
                      inputMode="tel"
                      className="mt-1.5 h-12"
                    />
                  </div>
                  <div>
                    <Label htmlFor="cnote">Комментарий (необязательно)</Label>
                    <Input
                      id="cnote"
                      maxLength={1000}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Пожелания, референс дизайна…"
                      className="mt-1.5 h-12"
                    />
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
                    <Checkbox
                      id="consent"
                      checked={consent}
                      onCheckedChange={(v) => setConsent(v === true)}
                      className="mt-0.5"
                    />
                    <div className="text-sm leading-relaxed">
                      <Label htmlFor="consent" className="cursor-pointer font-normal">
                        Я даю согласие на обработку моих персональных данных (имя, номер телефона) в
                        целях записи на услуги в соответствии с Федеральным законом от 27.07.2006
                        № 152-ФЗ «О персональных данных».
                      </Label>{" "}
                      <PrivacyPolicyDialog
                        masterName={settings?.masterName ?? "мастеру маникюра"}
                        triggerClassName="cursor-pointer text-primary underline underline-offset-2 hover:text-primary/80"
                      />
                    </div>
                  </div>
                  {error && (
                    <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
                  )}
                  <Button onClick={submitBooking} disabled={busy || !consent} className="h-12 w-full text-base cursor-pointer">
                    {busy ? "Отправляю…" : "Подтвердить запись"}
                  </Button>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
      <footer className="mx-auto max-w-2xl px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] text-center text-xs text-muted-foreground">
        Отправляя форму записи, вы даёте согласие на обработку персональных данных по 152-ФЗ.{" "}
        <PrivacyPolicyDialog
          masterName={settings?.masterName ?? "мастеру маникюра"}
          triggerClassName="cursor-pointer underline underline-offset-2 hover:text-foreground"
        />
      </footer>
    </div>
  );
}
