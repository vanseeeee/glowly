import { save, now, type State, sync, complete } from "./core.ts";
import { key, date } from "../shared/rules.ts";
export function seed(s: State) {
  const t = now(s);
  const list: [string, string, number, number[], number, number, number][] = [
    ["Нежная пенка", "Пенка", 2, [0, 2], 150, 60, 0],
    ["Увлажняющая сыворотка", "Сыворотка", 3, [0], 30, 42, 0],
    ["Солнцезащитный крем", "Крем", 0, [1], 50, 18, 0],
    ["Ночная маска", "Маска", 1, [2], 80, 75, 15],
  ];
  s.clock = +t.minus({ days: 12 });
  for (const [name, type, pack, slots, cap, pct, minutes] of list)
    save(
      s,
      {
        name,
        type,
        pack,
        slots,
        cap: cap * 1000,
        unit: "мл",
        days: [0, 1, 2, 3, 4, 5, 6],
        category: 0,
        minutes,
      },
      pct * cap * 10,
    );
  for (let i = 12; i >= 0; i--) {
    s.clock = +t.minus({ days: i });
    sync(s);
    for (const [j, p] of s.items.entries())
      if (i === 0 ? j === 0 : i % 4 !== j)
        complete(s, key(date(now(s)), p.slots[0]), p.id);
  }
  delete s.clock;
}
