import { useState } from "react";
import { DateTime } from "luxon";
import {
  ArchiveRestore,
  Check,
  ChevronRight,
  Clock3,
  Plus,
} from "lucide-react";
import {
  type Product,
  type View,
  packs,
  days,
  periods,
  categories,
  rates,
  pct,
  fmt,
  amount,
  forecast,
  dose,
  warning,
} from "../shared/rules";
import { Pack, shapes } from "./art";
import type { CSSProperties } from "react";
import type { Run } from "./api";
export function Badge({ p }: { p: Product }) {
  return warning(p) ? (
    <small className={"badge " + (pct(p) <= 10 ? "red" : "")}>
      {warning(p)}
    </small>
  ) : null;
}
export function Bag({
  v,
  open,
  add,
}: {
  v: View;
  open: (p: Product) => void;
  add: () => void;
}) {
  const [archive, set] = useState(false);
  const items = v.items.filter((p) => !p.left === archive);
  return (
    <>
      <div className="seg">
        <button className={!archive ? "on" : ""} onClick={() => set(false)}>
          В уходе
        </button>
        <button className={archive ? "on" : ""} onClick={() => set(true)}>
          Архив
        </button>
      </div>
      {items.map((p) => (
        <button className="line" key={p.id} onClick={() => open(p)}>
          <Pack pack={p.pack} level={pct(p)} />
          <div className="grow">
            <b>{p.name}</b>
            <small>
              {categories[p.category]} · {amount(p)}
            </small>
            <Badge p={p} />
          </div>
          <ChevronRight size={18} />
        </button>
      ))}
      {!items.length && (
        <p>
          {archive
            ? "Здесь будут закончившиеся средства."
            : "В косметичке пока нет средств."}
        </p>
      )}
      <button className="primary" onClick={add}>
        <Plus />
        Добавить средство
      </button>
    </>
  );
}
const num = (n: string) => Number(n.replace(",", "."));
export function Editor({ v, p, run }: { v: View; p?: Product; run: Run }) {
  const [original] = useState(p);
  p = original;
  const [name, N] = useState(p?.name || ""),
    [type, T] = useState(p?.type || "Пенка"),
    [pack, P] = useState(p?.pack ?? 2),
    [category, C] = useState(p?.category ?? 0);
  const [unit, U] = useState<Product["unit"]>(p?.unit || "мл"),
    [size, S] = useState(p ? String(p.cap / 1000) : "150");
  const [percent, R] = useState(p ? String(+pct(p).toFixed(7)) : "100");
  const [week, W] = useState(p?.days || [0, 1, 2, 3, 4, 5, 6]),
    [slots, L] = useState(p?.slots || [0]),
    [minutes, M] = useState(p?.minutes || 0);
  const cap = unit === "%" ? 100000 : Math.round(num(size) * 1000),
    level = num(percent) || 0;
  const left =
    unit === "шт"
      ? Math.round((cap * level) / 100000) * 1000
      : Math.round((cap * level) / 100);
  const draft: Product = {
    name,
    type,
    pack,
    category,
    unit,
    cap,
    left,
    days: week,
    slots,
    minutes,
    id: p?.id || "",
    from: p?.from || v.today,
    after: p?.after ?? -1,
    version: p?.version || 0,
  };
  const cost = dose(draft);
  const [, top, base] = shapes[pack];
  const sliderStyle = {
    "--fill":
      (base - ((base - top) * Math.min(100, Math.max(0, level))) / 100) / 1.14 +
      "%",
    "--start": "calc(" + top / 1.14 + "% - 8px)",
    "--range": "calc(" + (base - top) / 1.14 + "% + 16px)",
  } as CSSProperties;
  const valid =
    cap > 0 &&
    cap <= 1e9 &&
    percent !== "" &&
    num(percent) >= 0 &&
    num(percent) <= 100 &&
    week.length &&
    slots.length &&
    Number.isInteger(minutes) &&
    minutes >= 0 &&
    minutes <= 1440 &&
    (unit !== "шт" || cap % 1000 === 0);
  const f = valid
    ? forecast(
        draft,
        DateTime.fromMillis(v.now, { zone: v.settings.zone }),
        v.settings,
        v.plan,
      )
    : {};
  const toggle = (a: number[], i: number) =>
    a.includes(i) ? a.filter((j) => i !== j) : [...a, i];
  const [confirm, set] = useState(false);
  const [error, E] = useState("");
  function submit() {
    if (!valid || !name.trim()) {
      E("Проверьте название, объём, остаток, дни и время применения");
      return;
    }
    if (
      ((p && (left !== p.left || cap !== p.cap || unit !== p.unit)) || !left) &&
      !confirm
    ) {
      set(true);
      return;
    }
    void run(
      { action: "save", item: draft, left, id: p?.id, version: p?.version },
      true,
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onChange={() => {
        set(false);
        E("");
      }}
    >
      <label>
        Название
        <input
          value={name}
          onChange={(e) => N(e.target.value)}
          maxLength={80}
          required
          placeholder="Например, пенка"
        />
      </label>
      <div className="seg">
        {categories.map((x, i) => (
          <button
            type="button"
            className={category === i ? "on" : ""}
            key={x}
            onClick={() => C(i)}
          >
            {x}
          </button>
        ))}
      </div>
      <label>
        Тип средства
        <select value={type} onChange={(e) => T(e.target.value)}>
          {Object.keys(rates).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Упаковка</legend>
        <div className="packs">
          {packs.map((x, i) => (
            <button
              key={x}
              type="button"
              className={pack === i ? "on" : ""}
              onClick={() => {
                P(i);
                set(false);
                if (i === 6) {
                  U("шт");
                  S("10");
                } else if (unit === "шт") {
                  U("мл");
                  S("150");
                }
              }}
            >
              <Pack pack={i} />
              {x}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="pair">
        <label>
          {unit === "шт" ? "Количество" : "Полный объём"}
          <input
            disabled={unit === "%"}
            inputMode="decimal"
            value={unit === "%" ? "100" : size}
            onChange={(e) => S(e.target.value)}
          />
        </label>
        <label>
          Единицы
          <select
            disabled={pack === 6}
            value={unit}
            onChange={(e) => U(e.target.value as Product["unit"])}
          >
            {(pack === 6 ? ["шт"] : ["мл", "г", "%"]).map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="level">
        <div className="slider" style={sliderStyle}>
          <Pack
            pack={pack}
            level={Math.min(100, Math.max(0, level))}
          />
          <input
            aria-label="Уровень в упаковке"
            type="range"
            min="0"
            max="100"
            step="1"
            value={level}
            onChange={(e) => R(e.target.value)}
          />
        </div>
        <div className="grow">
          <label>
            Остаток, %
            <input
              inputMode="decimal"
              value={percent}
              onChange={(e) => R(e.target.value)}
            />
          </label>
          {cap > 0 && level <= 100 && level >= 0 && (
            <>
              <b>≈ {amount(draft)}</b>
              <Badge p={draft} />
            </>
          )}
        </div>
      </div>
      <small>
        {cost
          ? "Примерный расход по типу средства — " +
            fmt(cost / 1000) +
            " " +
            unit +
            " за отметку."
          : "Расход неизвестен. Обновляйте остаток вручную."}
      </small>
      <fieldset>
        <legend>Дни недели</legend>
        <div className="week">
          {days.map((x, i) => (
            <button
              type="button"
              key={x}
              className={week.includes(i) ? "on" : ""}
              onClick={() => W(toggle(week, i))}
            >
              {x}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="link"
          onClick={() => W(week.length === 7 ? [] : [0, 1, 2, 3, 4, 5, 6])}
        >
          {week.length === 7 ? "Снять выделение" : "Каждый день"}
        </button>
      </fieldset>
      <div className="seg">
        {periods.map((x, i) => (
          <button
            type="button"
            key={x}
            className={slots.includes(i) ? "on" : ""}
            onClick={() => L(toggle(slots, i))}
          >
            {x}
          </button>
        ))}
      </div>
      <label>
        Таймер в минутах · 0 без таймера
        <input
          type="number"
          min="0"
          max="1440"
          value={minutes || ""}
          placeholder="0"
          onChange={(e) => M(+e.target.value)}
        />
      </label>
      {left > 0 && (
        <div className="hint">
          Следующее применение
          <br />
          <b>
            {f.next
              ? DateTime.fromISO(f.next.slice(0, 10)).toFormat("d MMMM") +
                f.next.slice(10)
              : "Недостаточно данных"}
          </b>
          <small>
            {f.end
              ? "Запаса хватит примерно до " +
                DateTime.fromISO(f.end).toFormat("dd.MM.yyyy") +
                " · " +
                f.days +
                " дн."
              : "Прогноз расхода · Недостаточно данных"}
          </small>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {confirm && (
        <p>
          {!left
            ? "Средство уйдёт в архив."
            : p && !p.left
              ? "Средство вернётся в план со следующего периода."
              : "Скорректировать остаток без отметки процедуры?"}
        </p>
      )}
      <button className="primary">
        {confirm ? <Check /> : p && !p.left ? <ArchiveRestore /> : null}
        {confirm
          ? "Подтвердить"
          : p
            ? "Сохранить изменения"
            : "Добавить средство"}
      </button>
    </form>
  );
}
