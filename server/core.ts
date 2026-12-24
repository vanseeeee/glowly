import { DateTime } from "luxon";
import { randomBytes } from "node:crypto";
import {
  type View,
  type Message,
  type Product,
  type Task,
  at,
  date,
  dose,
  key,
  rules,
  scheduled,
  schema,
  settings,
} from "../shared/rules.ts";
import { z } from "zod";
type Job = { due: number; kind: "first" | "repeat" | "later"; tries: number };
export type State = Omit<View, "local" | "now" | "today" | "frozen"> & {
  clock?: number;
  cursor: string;
  jobs: Record<string, Job>;
  sent: Record<string, boolean>;
  blocked?: boolean;
  deviceSeen?: boolean;
  moves: { id: string; when: number; left: number; reason: string }[];
  failures: Record<string, number>;
};
export const id = () => randomBytes(8).toString("hex");
export function fresh(zone = "UTC"): State {
  return {
    settings: settings.parse({
      zone,
      times: rules.defaultTimes,
      dark: false,
      theme: "rose",
    }),
    items: [],
    plan: {},
    points: 0,
    entries: [],
    timers: {},
    chat: [],
    cursor: "",
    jobs: {},
    sent: {},
    moves: [],
    failures: {},
  };
}
export const now = (s: State) =>
  DateTime.fromMillis(s.clock ?? Date.now(), { zone: s.settings.zone });
export function need(
  value: unknown,
  msg = "Действие недоступно",
): asserts value {
  if (!value) throw new Error(msg);
}
export const get = (s: State, pid: string) => {
  const p = s.items.find((x) => x.id === pid);
  need(p, "Средство не найдено");
  return p;
};
export function generate(s: State, d: DateTime) {
  for (let i = 0; i < 3; i++) {
    const k = key(date(d), i);
    const tasks = (s.plan[k] || []).filter((t) => t.done);
    for (const p of s.items)
      if (scheduled(p, d, i) && !tasks.some((t) => t.id === p.id))
        tasks.push({ id: p.id, name: p.name });
    if (tasks.length) s.plan[k] = tasks;
    else delete s.plan[k];
  }
}
export function sync(s: State) {
  const t = now(s),
    day = date(t);
  let d = DateTime.fromISO(s.cursor || day, { zone: s.settings.zone });
  while (date(d) < day) {
    generate(s, d);
    d = d.plus({ days: 1 });
  }
  s.cursor = day;
  generate(s, t);
  for (const k of Object.keys(s.jobs)) if (!k.startsWith(day)) delete s.jobs[k];
  for (let i = 0; i < 3; i++) {
    const k = key(day, i),
      due = at(s.settings, t, i);
    if (!s.plan[k]?.some((x) => !x.done)) {
      delete s.jobs[k];
      continue;
    }
    if (
      !s.sent[k] &&
      (!s.jobs[k] || (s.jobs[k].kind === "first" && !s.jobs[k].tries))
    )
      s.jobs[k] = { due, kind: "first", tries: 0 };
  }
}
export function view(s: State, month: string, local: boolean): View {
  const t = now(s),
    today = date(t);
  const shadow = { ...s, plan: { ...s.plan } };
  let d = DateTime.fromISO((month || today.slice(0, 7)) + "-01", {
    zone: s.settings.zone,
  });
  need(d.isValid);
  for (let i = 0; i < d.daysInMonth!; i++) {
    const x = d.plus({ days: i });
    if (date(x) > today) generate(shadow, x);
  }
  const plan = Object.fromEntries(
    Object.entries(shadow.plan).filter(
      ([k]) => k.startsWith(month || today.slice(0, 7)) || k.startsWith(today),
    ),
  );
  return {
    settings: s.settings,
    items: s.items,
    plan,
    points: s.points,
    entries: s.entries,
    timers: s.timers,
    chat: local ? s.chat : [],
    now: +t,
    today,
    local,
    frozen: s.clock !== undefined,
  };
}
function move(s: State, p: Product, left: number, reason: string) {
  need(
    Number.isInteger(left) &&
      left >= 0 &&
      left <= p.cap &&
      (p.unit !== "шт" || left % 1000 === 0),
    "Проверьте остаток",
  );
  p.left = left;
  p.version++;
  s.moves.push({ id: p.id, when: +now(s), left, reason });
}
export function save(
  s: State,
  data: unknown,
  left: number,
  pid?: string,
  version?: number,
) {
  const input = schema.parse(data),
    t = now(s);
  const p: Product = pid
    ? get(s, pid)
    : { ...input, id: id(), version: 0, left: 0, from: date(t), after: -1 };
  if (pid)
    need(p.version === version, "Остаток изменился. Откройте карточку заново");
  if (pid && !p.left && left) {
    p.from = date(t);
    p.after = [0, 1, 2].filter((i) => at(s.settings, t, i) <= +t).at(-1) ?? -1;
  }
  Object.assign(p, input);
  move(s, p, left, "manual");
  if (!pid) s.items.push(p);
  sync(s);
  return p;
}
export function complete(s: State, k: string, pid: string) {
  const t = now(s);
  need(k.startsWith(date(t) + "_"), "День уже закрыт");
  const task = s.plan[k]?.find((x) => x.id === pid);
  need(task, "Процедура недоступна");
  if (task.done) return false;
  const p = get(s, pid);
  need(p.left);
  task.done = +t;
  move(s, p, Math.max(0, p.left - dose(p)), k);
  s.points += rules.points;
  sync(s);
  return true;
}
export function later(s: State, k: string) {
  need(
    k.startsWith(date(now(s)) + "_") &&
      s.sent[k] &&
      s.plan[k]?.some((t) => !t.done),
    "Напоминание уже неактуально",
  );
  s.jobs[k] = { due: +now(s) + rules.repeat * 60000, kind: "later", tries: 0 };
}
export function timer(s: State, pid: string, cancel: boolean) {
  const p = get(s, pid);
  if (cancel) {
    delete s.timers[pid];
    delete s.failures[pid];
  } else {
    need(p.minutes && p.left);
    s.timers[pid] ??= +now(s) + p.minutes * 60000;
  }
}
export function configure(s: State, raw: unknown) {
  const prefs = settings.parse(raw);
  need(
    prefs.theme !== "iris" ||
      1 + Math.floor(s.points / rules.level) >= rules.reward,
  );
  s.settings = prefs;
  for (const [k, j] of Object.entries(s.jobs))
    if (j.kind === "first") delete s.jobs[k];
  sync(s);
}
export function compose(s: State, k: string, kind: string, mid = 0): Message {
  const all = s.plan[k] || [],
    open = all.filter((t) => !t.done);
  const title = ["Утренний", "Дневной", "Вечерний"][Number(k.at(-1))];
  const buttons = open.map((t) => ({
    text: "✓ " + t.name,
    data: "c:" + k + ":" + t.id,
  }));
  if (open.length) buttons.push({ text: "Напомнить позже", data: "l:" + k });
  return {
    group: k,
    kind,
    id: mid,
    text: title + " уход · " + (all.length - open.length) + " из " + all.length,
    buttons,
  };
}
export type Deliver = (msg: Message) => Promise<number>;
export function fake(s: State): Deliver {
  return async (m) => {
    const n = (s.chat.at(-1)?.id ?? 0) + 1;
    s.chat.push({ ...m, id: n });
    s.chat = s.chat.slice(-60);
    return n;
  };
}
export async function dispatch(s: State, send: Deliver) {
  sync(s);
  const t = +now(s);
  if (s.blocked) return;
  for (const [k, j] of Object.entries(s.jobs)) {
    if (j.due > t) continue;
    if (t - j.due > rules.grace * 60000) {
      delete s.jobs[k];
      s.sent[k] = true;
      continue;
    }
    try {
      const msg = compose(s, k, j.kind);
      const mid = await send(msg);
      if (!s.chat.some((x) => x.id === mid)) s.chat.push({ ...msg, id: mid });
      s.chat = s.chat.slice(-60);
      s.sent[k] = true;
      delete s.jobs[k];
      if (j.kind === "first")
        s.jobs[k] = { due: t + rules.repeat * 60000, kind: "repeat", tries: 0 };
    } catch (e: any) {
      if (e.error_code === 403) {
        s.blocked = true;
        return;
      }
      if (++j.tries >= rules.attempts) {
        s.sent[k] = true;
        delete s.jobs[k];
      } else
        j.due =
          t + Math.max(30 * j.tries, e.parameters?.retry_after || 0) * 1000;
    }
  }
  for (const [pid, due] of Object.entries(s.timers)) {
    if (t < due) continue;
    try {
      if (t - due < 86400000)
        await send({
          kind: "timer",
          id: 0,
          text: "Таймер завершён · " + get(s, pid).name,
          buttons: [],
        });
    } catch (e: any) {
      if (e.error_code === 403) {
        s.blocked = true;
        return;
      }
      s.failures[pid] = (s.failures[pid] || 0) + 1;
      if (s.failures[pid] < rules.attempts) {
        s.timers[pid] = t + 30000;
        continue;
      }
    }
    delete s.timers[pid];
    delete s.failures[pid];
  }
}
export function callback(s: State, data: string, mid: number) {
  const msg = s.chat.find((x) => x.id === mid);
  need(
    msg?.buttons.some((b) => b.data === data),
    "Кнопка уже неактуальна",
  );
  const [action, k, pid] = data.split(":");
  if (action === "c") complete(s, k, pid);
  else later(s, k);
}
export const daySchema = z.iso.date();
