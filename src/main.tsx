import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DateTime, Settings } from "luxon";
import {
  CalendarDays,
  ChartNoAxesColumn,
  BookHeart,
  ShoppingBag,
  UserRound,
  ChevronLeft,
  ChevronRight,
  Plus,
  Check,
  Sunrise,
  Sun,
  Moon,
  Timer,
  X,
  ArrowLeft,
  Clock3,
  MessagesSquare,
  ArrowUpRight,
  RotateCcw,
} from "lucide-react";
import {
  rules,
  periods,
  days,
  type View,
  type Product,
  key,
  date,
  pct,
  amount,
  timesFor,
} from "../shared/rules";
import { request, demo, type Action } from "./api";
import { Bag, Editor, Badge } from "./editor";
import { Pack, Still, Bloom } from "./art";
import { Profile, Chat, Stats, Diary } from "./extras";
import "@fontsource-variable/manrope";
import "./style.css";
Settings.defaultLocale = "ru";
document.title = rules.title;
const tabs = ["Календарь", "Статистика", "Дневник кожи"];
const icons = [CalendarDays, ChartNoAxesColumn, BookHeart];
const labels = {
  bag: "Косметичка",
  profile: "Профиль и настройки",
  chat: "Чат бота",
  add: "Новое средство",
  edit: "Карточка средства",
};
type Sheet = keyof typeof labels;
const asDate = (d: string) => DateTime.fromISO(d);

function countdown(value: number) {
  const n = Math.max(Math.ceil(value / 1000), 0);
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}
function App() {
  const [v, V] = useState<View>(),
    [day, D] = useState(""),
    [page, G] = useState(0),
    [sheet, H] = useState<Sheet>(),
    [pid, I] = useState(""),
    [error, E] = useState(""),
    [toast, B] = useState(""),
    [elapsed, A] = useState(0);
  const busy = useRef(false),
    serial = useRef(0),
    loaded = useRef(0),
    popup = useRef<HTMLDialogElement>(null),
    focus = useRef<HTMLDivElement>(null),
    ref = useRef(day),
    notice = useRef(0);
  function select(d: string) {
    ref.current = d;
    D(d);
  }
  function close() {
    H(undefined);
  }
  function flash(str: string) {
    B(str);
    window.clearTimeout(notice.current);
    notice.current = window.setTimeout(() => B(""), 3400);
  }
  async function run(payload: Action, exit = false) {
    if (busy.current) return false;
    const writing = payload.action !== "read";
    busy.current = writing;
    const seq = ++serial.current;
    const target = ref.current;
    try {
      const w = await request({ ...payload, month: target.slice(0, 7) });
      if (seq !== serial.current) return false;
      if (
        !target ||
        ["clock", "settings"].includes(String(payload.action)) ||
        (target === v?.today && w.today !== v.today)
      )
        select(w.today);
      V(w);
      E("");
      loaded.current = Date.now();
      A(0);
      if (exit) close();
      if (payload.action === "complete" || payload.action === "button") {
        const archived = w.items.find(
          (p) => p.left === 0 && v?.items.some((o) => o.id === p.id && o.left),
        );
        flash(
          archived
            ? archived.name + " в архиве. Остаток можно уточнить в косметичке."
            : String(payload.data).startsWith("l:")
              ? "Повтор отложен"
              : "Готово ✓",
        );
        try {
          window.Telegram?.WebApp.HapticFeedback?.notificationOccurred(
            "success",
          );
        } catch {}
      }
      if (payload.action === "save") flash("Средство сохранено");
      return true;
    } catch (e) {
      if (seq === serial.current)
        E(
          e instanceof Error && /^[А-ЯЁ]/.test(e.message)
            ? e.message
            : "Нет связи с сервером. Проверьте подключение.",
        );
      return false;
    } finally {
      if (writing) {
        busy.current = false;
        if (ref.current.slice(0, 7) !== target.slice(0, 7))
          void run({ action: "read" });
      }
    }
  }
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    void run({ action: "read" });
    const poll = window.setInterval(() => {
      if (!document.hidden) void latest.current({ action: "read" });
    }, 7000);
    const refresh = () => {
      if (!document.hidden) void latest.current({ action: "read" });
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    if (!v || v.frozen || !Object.keys(v.timers).length) return;
    const interval = setInterval(() => A(Date.now() - loaded.current), 1000);
    return () => clearInterval(interval);
  }, [v]);
  useEffect(() => {
    if (!sheet) {
      popup.current?.close();
      return;
    }
    popup.current?.showModal();
    popup.current?.scrollTo(0, 0);
    popup.current?.focus();
    const back = window.Telegram?.WebApp.BackButton;
    back?.show();
    back?.onClick(close);
    return () => {
      back?.offClick(close);
      back?.hide();
    };
  }, [sheet]);
  useEffect(() => {
    if (!v) return;
    document.documentElement.dataset.theme = v.settings.theme;
    document.documentElement.classList.toggle("dark", v.settings.dark);
  }, [v?.settings.theme, v?.settings.dark]);
  const alert = error && (
    <div role="alert" className="alert">
      {error}
      <button onClick={() => run({ action: "read" })}>
        <RotateCcw size={16} />
        Повторить
      </button>
      <button aria-label="Закрыть ошибку" onClick={() => E("")}>
        <X />
      </button>
    </div>
  );
  if (!v || !day)
    return (
      <div className="loading">
        <Bloom />
        {alert || "Открываем календарь…"}
      </div>
    );
  const today = v.today,
    d = asDate(day),
    month = day.slice(0, 7),
    first = d.startOf("month");
  const tasks = (day: string) =>
    periods.map((_, i) => v.plan[key(day, i)] || []);
  const summary = (day: string) => {
    const a = tasks(day).flat();
    return [a.filter((t) => t.done).length, a.length];
  };
  const [done, total] = summary(day);
  function go(target: string, jump = false) {
    const load = target.slice(0, 7) !== month;
    select(target);
    if (load) void run({ action: "read" });
    if (jump)
      requestAnimationFrame(() =>
        focus.current?.scrollIntoView({
          block: "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        }),
      );
  }
  const edit = (p: Product) => {
    I(p.id);
    H("edit");
  };
  const monthBar = (
    <div className="bar">
      <h2>{d.toFormat("LLLL yyyy")}</h2>
      <button className="today" onClick={() => go(today, page === 0)}>
        Сегодня
      </button>
      <button
        aria-label="Предыдущий месяц"
        onClick={() => go(date(first.minus({ months: 1 })))}
      >
        <ChevronLeft />
      </button>
      <button
        aria-label="Следующий месяц"
        onClick={() => go(date(first.plus({ months: 1 })))}
      >
        <ChevronRight />
      </button>
    </div>
  );
  return (
    <main>
      <header>
        <div className="brand">
          <Bloom />
          <h1>{rules.title}</h1>
        </div>
        <button className="bag" onClick={() => H("bag")}>
          <ShoppingBag size={19} />
          Косметичка
        </button>
        <button
          aria-label="Профиль и настройки"
          className="avatar"
          onClick={() => H("profile")}
        >
          <UserRound />
        </button>
      </header>
      {v.local && (demo || v.frozen) && (
        <button className="mode" onClick={() => H("chat")}>
          <Clock3 size={16} />
          {demo ? "Демопример · " : ""}
          {DateTime.fromMillis(v.now, { zone: v.settings.zone }).toFormat(
            "dd.MM HH:mm",
          )}{" "}
          · Чат бота
        </button>
      )}
      {!sheet && alert}
      <div key={page} className={"screen p" + page}>
        {page !== 0 && <h2 className="heading">{tabs[page]}</h2>}
        {page === 2 ? (
          <Diary v={v} run={run} day={day} />
        ) : (
          <section className="card calendar">
            {monthBar}
            {page === 1 ? (
              <Stats v={v} month={month} />
            ) : (
              <>
                <div className="grid" key={month}>
                  {days.map((x) => (
                    <small key={x}>{x}</small>
                  ))}
                  {Array.from(
                    {
                      length:
                        Math.ceil((first.weekday - 1 + d.daysInMonth!) / 7) * 7,
                    },
                    (_, i) => {
                      const x = first.plus({ days: i - first.weekday + 1 }),
                        val = date(x),
                        [n, m] = summary(val);
                      return (
                        <button
                          key={i}
                          aria-label={
                            x.toFormat("d MMMM yyyy") +
                            (m ? " · " + n + " из " + m : "")
                          }
                          aria-pressed={val === day}
                          className={
                            (val === day ? "chosen " : "") +
                            (val === today ? "current " : "") +
                            (x.month !== d.month ? "other " : "") +
                            (m && n === m
                              ? "all "
                              : m && val < today
                                ? "miss"
                                : "")
                          }
                          onClick={() => go(val)}
                        >
                          <span>
                            {x.day}
                            {!!m && x.month === d.month && (
                              <em>
                                {n}/{m}
                              </em>
                            )}
                          </span>
                        </button>
                      );
                    },
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {page === 0 && (
          <div className="daily" ref={focus}>
            <div className="daybar">
              <div>
                <h2>
                  {day === today ? "Сегодня" : d.toFormat("cccc")},{" "}
                  {d.toFormat("d MMMM")}
                </h2>
                {!!total && (
                  <small>
                    Выполнено {done} из {total}
                  </small>
                )}
              </div>
              <button aria-label="Новое средство" onClick={() => H("add")}>
                <Plus />
              </button>
            </div>
            <div key={day} className="agenda">
              {!total && (
                <div className="empty card">
                  <Still />
                  <h3>
                    {!v.items.length
                      ? "Добавьте первое средство"
                      : "День без процедур"}
                  </h3>
                  <p>
                    {!v.items.length
                      ? "Составьте свой план ухода и получайте напоминания в чате."
                      : "На эту дату ничего не запланировано."}
                  </p>
                  <button className="primary" onClick={() => H("add")}>
                    <Plus size={19} />
                    Добавить средство
                  </button>
                </div>
              )}
              {tasks(day).map((group, i) => {
                if (!group.length) return null;
                const Icon = [Sunrise, Sun, Moon][i];
                return (
                  <section className={"period card slot" + i} key={i}>
                    <div className="periodHead">
                      <Icon />
                      <h3>{periods[i]}</h3>
                      <time>{timesFor(v.settings, d)[i]}</time>
                    </div>
                    {group.map((task) => {
                      const p = v.items.find((p) => p.id === task.id)!;
                      const timer = v.timers[p.id];
                      return (
                        <div
                          key={p.id}
                          className={"routine " + (task.done ? "checked" : "")}
                        >
                          <div className="row">
                            <button className="info" onClick={() => edit(p)}>
                              <Pack
                                level={pct(p)}
                                pack={p.pack}
                              />
                              <div className="grow">
                                <b>{task.name}</b>
                                <small>
                                  {task.done
                                    ? "Готово"
                                    : day < today
                                      ? "Пропущено"
                                      : "В плане"}{" "}
                                  · ≈ {amount(p)}
                                </small>
                                <Badge p={p} />
                              </div>
                            </button>
                            <button
                              className="mark"
                              aria-label={
                                (task.done ? "Готово — " : "Отметить — ") +
                                task.name
                              }
                              disabled={!!task.done || day !== today}
                              onClick={() =>
                                run({
                                  action: "complete",
                                  group: key(day, i),
                                  id: p.id,
                                })
                              }
                            >
                              <Check />
                            </button>
                          </div>
                          {(p.minutes > 0 || timer) &&
                            day === today &&
                            !!p.left && (
                              <button
                                className="timer"
                                onClick={() =>
                                  run({
                                    action: "timer",
                                    id: p.id,
                                    cancel: !!timer,
                                  })
                                }
                              >
                                <Timer size={17} />
                                {timer
                                  ? countdown(timer - v.now - elapsed) +
                                    " · Отменить"
                                  : "Начать таймер · " + p.minutes + " мин"}
                              </button>
                            )}
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </div>
            {v.local && !!v.items.length && (
              <button className="sim" onClick={() => H("chat")}>
                <MessagesSquare size={17} />
                Чат бота
                <ArrowUpRight size={16} />
              </button>
            )}
          </div>
        )}
      </div>
      <nav>
        {tabs.map((x, i) => {
          const Icon = icons[i];
          return (
            <button
              key={x}
              aria-current={page === i ? "page" : undefined}
              onClick={() => {
                if (page === 0 && i === 0) go(today, true);
                else {
                  G(i);
                  window.scrollTo(0, 0);
                }
              }}
            >
              <Icon />
              {x}
            </button>
          );
        })}
      </nav>
      <dialog
        ref={popup}
        onCancel={close}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        {sheet && (
          <div className="sheet">
            <div className="sheetHead">
              <h2>{labels[sheet]}</h2>
              <button aria-label="Закрыть" onClick={close}>
                <X />
              </button>
            </div>
            {alert}
            {sheet === "bag" ? (
              <Bag v={v} open={edit} add={() => H("add")} />
            ) : sheet === "profile" ? (
              <Profile v={v} run={run} chat={() => H("chat")} />
            ) : sheet === "chat" ? (
              <Chat
                v={v}
                run={run}
                close={() => {
                  close();
                  G(0);
                  go(today);
                }}
              />
            ) : (
              <Editor
                key={sheet + pid}
                v={v}
                run={run}
                p={
                  sheet === "edit"
                    ? v.items.find((p) => p.id === pid)
                    : undefined
                }
              />
            )}
            {toast && <div className="toast">{toast}</div>}
          </div>
        )}
      </dialog>
      {!sheet && toast && <div className="toast">{toast}</div>}
    </main>
  );
}
async function boot() {
  if (location.hash.includes("tgWebAppData") || sessionStorage.getItem("tg")) {
    sessionStorage.setItem("tg", "1");
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    await new Promise((resolve) => {
      script.onload = script.onerror = resolve;
      document.head.append(script);
    });
    window.Telegram?.WebApp.ready();
    window.Telegram?.WebApp.expand();
  }
  createRoot(document.getElementById("root")!).render(<App />);
}
void boot();
