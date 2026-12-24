import { DateTime } from "luxon";
import { z } from "zod";
export const rules = {
  title: "glowly",
  points: 1,
  level: 10,
  reward: 2,
  repeat: 15,
  grace: 30,
  attempts: 3,
  photoBytes: 5 * 1024 * 1024,
  defaultTimes: [
    ["08:00", "13:00", "21:00"],
    ["09:00", "14:00", "22:00"],
  ],
};
export const periods = ["Утро", "День", "Вечер"];
export const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
export const packs = [
  "Тюбик",
  "Баночка",
  "Дозатор",
  "Пипетка",
  "Спрей",
  "Бутылочка",
  "Пакетики",
];
export const categories = ["Лицо", "Волосы", "Тело"];
// мл, г, число применений без известной вместимости
export const rates: Record<string, number[]> = {
  Пенка: [1.5, 1.5, 100],
  Крем: [0.5, 0.5, 100],
  Сыворотка: [0.3, 0.3, 100],
  Тоник: [2, 2, 75],
  Шампунь: [8, 8, 35],
  Гель: [4, 4, 50],
  Маска: [5, 5, 20],
  Другое: [0, 0, 0],
};
const index = (n: number) => z.number().int().min(0).lt(n);
export const schema = z
  .object({
    name: z.string().trim().min(1).max(80),
    category: index(3),
    type: z.string().refine((v) => Object.hasOwn(rates, v)),
    pack: index(7),
    unit: z.enum(["мл", "г", "%", "шт"]),
    cap: z.number().int().positive().max(1000000000),
    days: z.array(index(7)).min(1).max(7),
    slots: z.array(index(3)).min(1).max(3),
    minutes: z.number().int().min(0).max(1440),
  })
  .refine(
    (p) =>
      (p.pack === 6) === (p.unit === "шт") &&
      (p.unit !== "%" || p.cap === 100000) &&
      (p.unit !== "шт" || p.cap % 1000 === 0),
  );
export type Input = z.infer<typeof schema>;
export type Product = Input & {
  id: string;
  left: number;
  version: number;
  from: string;
  after: number;
};
export const settings = z.object({
  zone: z
    .string()
    .max(80)
    .refine(
      (x) =>
        DateTime.now().setZone(x).isValid && (x === "UTC" || x.includes("/")),
    ),
  times: z
    .array(
      z
        .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/))
        .length(3)
        .refine((a) => a[0] < a[1] && a[1] < a[2]),
    )
    .length(2),
  theme: z.enum(["rose", "mint", "iris"]),
  dark: z.boolean(),
});
export type Settings = z.infer<typeof settings>;
export function dose(p: Input) {
  const [ml, g, n] = rates[p.type];
  return p.unit === "шт"
    ? 1000
    : p.unit === "%"
      ? n
        ? Math.round(100000 / n)
        : 0
      : (p.unit === "г" ? g : ml) * 1000;
}
export const pct = (p: Product) => (100 * p.left) / p.cap;
export const warning = (p: Product) =>
  !p.left
    ? "В архиве"
    : pct(p) <= 10
      ? "Заканчивается"
      : pct(p) <= 20
        ? "Осталось мало"
        : "";
export const fmt = (n: number) =>
  n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
export const amount = (p: Product) =>
  fmt(p.left / 1000) +
  " " +
  p.unit +
  (p.unit === "%" ? "" : " · " + fmt(pct(p)) + "%");
export const date = (d: DateTime) => d.toISODate()!;
export const key = (d: string, i: number) => d + "_" + i;
export type Task = { id: string; name: string; done?: number };
export type Plan = Record<string, Task[]>;
export function scheduled(p: Product, d: DateTime, i: number) {
  return (
    p.left > 0 &&
    p.days.includes(d.weekday - 1) &&
    p.slots.includes(i) &&
    (date(d) > p.from || (date(d) === p.from && i > p.after))
  );
}
export const timesFor = (s: Settings, d: DateTime) =>
  s.times[Number(d.weekday > 5)];
export function at(s: Settings, d: DateTime, i: number) {
  const [hour, minute] = timesFor(s, d)[i].split(":").map(Number);
  return d.set({ hour, minute, second: 0, millisecond: 0 }).toMillis();
}
export function forecast(p: Product, now: DateTime, s: Settings, plan: Plan) {
  const cost = dose(p);
  if (!p.left || !p.days.length || !p.slots.length) return {};
  let n = cost ? Math.ceil(p.left / cost) : Infinity;
  let next: string | undefined;
  for (let j = 0; j <= 7; j++) {
    const d = now.plus({ days: j });
    for (let i = 0; i < 3; i++) {
      if (
        !scheduled(p, d, i) ||
        at(s, d, i) < +now.startOf("minute") ||
        plan[key(date(d), i)]?.some((t) => t.id === p.id && t.done)
      )
        continue;
      next ??= date(d) + " · " + timesFor(s, d)[i];
      if (!--n) return { next, end: date(d), days: j };
    }
  }
  if (!cost) return { next };
  const weekly = new Set(p.days).size * new Set(p.slots).size;
  const weeks = Math.floor((n - 1) / weekly);
  n -= weeks * weekly;
  for (let j = 8 + weeks * 7; j < 15 + weeks * 7; j++) {
    const d = now.plus({ days: j });
    for (let i = 0; i < 3; i++)
      if (scheduled(p, d, i) && !--n) return { next, end: date(d), days: j };
  }
  return { next };
}
export type Entry = { id: string; day: string; note: string; photo: boolean };
export type Message = {
  id: number;
  group?: string;
  text: string;
  buttons: { text: string; data: string }[];
  kind: string;
};
export type View = {
  now: number;
  today: string;
  settings: Settings;
  items: Product[];
  plan: Plan;
  points: number;
  entries: Entry[];
  timers: Record<string, number>;
  chat: Message[];
  local: boolean;
  frozen: boolean;
};
