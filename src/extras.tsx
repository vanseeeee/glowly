import { useEffect, useState, useLayoutEffect } from "react";
import {Pack} from "./art";
import { DateTime, IANAZone } from "luxon";
import {
  ImagePlus,
  Trash2,
  Check,
  LockKeyhole,
  MessagesSquare,
  Send,
  ChevronRight,
  Sun,
  Moon,
} from "lucide-react";
import { rules, periods, type View, type Settings } from "../shared/rules";
import { api, demo, type Run } from "./api";
type Props = { v: View; run: Run };
export function Profile({ v, run, chat }: Props & { chat: () => void }) {
  const [s, set] = useState(v.settings);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = s.theme;
    root.classList.toggle("dark", s.dark);
    return () => {
      root.dataset.theme = v.settings.theme;
      root.classList.toggle("dark", v.settings.dark);
    };
  }, [s.theme, s.dark, v.settings.theme, v.settings.dark]);
  const level = 1 + Math.floor(v.points / rules.level);
  const valid =
    IANAZone.isValidZone(s.zone) &&
    s.times.every((a) => a[0] && a[0] < a[1] && a[1] < a[2]);
  return (
    <>
      <div className="hint">
        <b>
          Уровень {level} · {v.points} баллов
        </b>
        <progress max={rules.level} value={v.points % rules.level} />
        <small>
          До следующего уровня · {rules.level - (v.points % rules.level)} балл.
          За каждую отметку +{rules.points}.
        </small>
      </div>
      {v.local && (
        <>
          <button className="line" onClick={chat}>
            <MessagesSquare />
            Чат и тестовые часы
            <ChevronRight />
          </button>
          <a className="link" href={demo ? "/" : "/?demo"}>
            {demo ? "Вернуться к своим данным" : "Открыть демопример"}
          </a>
        </>
      )}
      <h3>Оформление</h3>
      <div className="theme-sample" aria-hidden="true">
        <Pack pack={0} level={58} />
        <Pack pack={2} level={75} />
        <Pack pack={3} level={44} />
        <Pack pack={1} level={67} />
      </div>
      <div className="seg">
        {(["rose", "mint", "iris"] as const).map((theme, i) => (
          <button
            key={theme}
            disabled={i === 2 && level < rules.reward}
            className={s.theme === theme ? "on" : ""}
            onClick={() => set({ ...s, theme })}
          >
            {i === 2 && level < rules.reward && <LockKeyhole size={14} />}
            {["Пион", "Мята", "Ирис"][i]}
          </button>
        ))}
      </div>
      {level < rules.reward && (
        <small>Тема «Ирис» откроется на уровне {rules.reward}</small>
      )}
      <div className="seg">
        <button
          className={!s.dark ? "on" : ""}
          onClick={() => set({ ...s, dark: false })}
        >
          <Sun />
          Светлая
        </button>
        <button
          className={s.dark ? "on" : ""}
          onClick={() => set({ ...s, dark: true })}
        >
          <Moon />
          Тёмная
        </button>
      </div>
      <label>
        Часовой пояс
        <input
          list="zones"
          value={s.zone}
          onChange={(e) => set({ ...s, zone: e.target.value })}
        />
      </label>
      <datalist id="zones">
        {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
          <option key={z}>{z}</option>
        ))}
      </datalist>
      {s.times.map((a, i) => (
        <fieldset key={i}>
          <legend>{i ? "Суббота и воскресенье" : "Будние дни"}</legend>
          <div className="pair">
            {a.map((hh, j) => (
              <label key={j}>
                {periods[j]}
                <input
                  type="time"
                  value={hh}
                  onChange={(e) => {
                    const x = structuredClone(s);
                    x.times[i][j] = e.target.value;
                    set(x);
                  }}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {!valid && <p>Проверьте часовой пояс и укажите время по возрастанию.</p>}
      <button
        className="primary"
        disabled={!valid}
        onClick={() => run({ action: "settings", settings: s }, true)}
      >
        Сохранить
      </button>
    </>
  );
}
export function Chat({ v, run, close }: Props & { close: () => void }) {
  const t = DateTime.fromMillis(v.now, { zone: v.settings.zone });
  const [value, set] = useState(t.toFormat("yyyy-MM-dd'T'HH:mm"));
  const clock = async (time: string | null) => {
    if (await run({ action: "clock", time }))
      set(
        (time
          ? DateTime.fromISO(time, { zone: v.settings.zone })
          : DateTime.now().setZone(v.settings.zone)
        ).toFormat("yyyy-MM-dd'T'HH:mm"),
      );
  };
  return (
    <>
      <div className="hint">
        {v.frozen ? "Часы на паузе" : "Местное время"} ·{" "}
        {t.toFormat("dd.MM.yyyy HH:mm")}
        <small>{v.settings.zone}</small>
      </div>
      <label>
        Тестовая дата и время
        <input
          type="datetime-local"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="seg">
        <button className="on" onClick={() => clock(value)}>
          Установить
        </button>
        {[7, 15].map((m) => (
          <button key={m} onClick={() => clock(t.plus({ minutes: m }).toISO())}>
            +{m} мин
          </button>
        ))}
      </div>
      <button
        className="link"
        onClick={() =>
          clock(t.startOf("week").plus({ weeks: 1, hours: 8 }).toISO())
        }
      >
        Следующий понедельник, 08:00
      </button>
      <button className="link" onClick={() => clock(null)}>
        Вернуть реальное время
      </button>
      <div className="bubble">
        <b>{rules.title}</b>
        <button onClick={close}>Открыть календарь</button>
      </div>
      {[...v.chat].reverse().map((m) => (
        <div key={m.id} className="bubble">
          <small>
            {m.group?.split("_")[0]}{" "}
            {
              (
                { first: "", repeat: "Повтор", later: "Отложено" } as Record<
                  string,
                  string
                >
              )[m.kind]
            }
          </small>
          <b>{m.text}</b>
          {m.buttons.map((b) => (
            <button
              key={b.data}
              onClick={() => run({ action: "button", data: b.data, mid: m.id })}
            >
              {b.text}
            </button>
          ))}
          <button onClick={close}>Открыть календарь</button>
        </div>
      ))}
    </>
  );
}
function Photo({ id }: { id: string }) {
  const [src, set] = useState("");
  const [retry, R] = useState(0);
  useEffect(() => {
    let active = true,
      url = "";
    api({ action: "photo", id })
      .then((r) => r.blob())
      .then((b) => {
        if (active) {
          url = URL.createObjectURL(b);
          set(url);
        }
      })
      .catch(() => set("error"));
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [id, retry]);
  return src === "error" ? (
    <button onClick={() => R(retry + 1)}>Повторить загрузку</button>
  ) : src ? (
    <img alt="Фото из дневника" src={src} />
  ) : (
    <p>Загрузка…</p>
  );
}
export function Diary({ v, run, day }: Props & { day: string }) {
  const [note, N] = useState(""),
    [photo, P] = useState(""),
    [d, D] = useState(day),
    [error, E] = useState("");
  const [remove, R] = useState("");
  const list = v.entries.filter((e) => e.day === d);
  return (
    <>
      <section className="card diary">
        <label>
          Дата записи
          <input type="date" value={d} onChange={(e) => D(e.target.value)} />
        </label>
        <label>
          Состояние кожи
          <textarea
            maxLength={800}
            rows={4}
            value={note}
            onChange={(e) => N(e.target.value)}
            placeholder="Как чувствует себя кожа сегодня?"
          />
        </label>
        {v.local && (
          <label className="upload">
            <ImagePlus />
            {photo ? "Заменить фото" : "Добавить фото"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                P("");
                E("");
                if (f.size > rules.photoBytes) {
                  E("Фото должно быть до 5 МБ");
                  return;
                }
                const r = new FileReader();
                r.onload = () => P(String(r.result));
                r.readAsDataURL(f);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {error && <p>{error}</p>}
        {photo && (
          <>
            <img src={photo} alt="Предпросмотр" />
            <button className="link" onClick={() => P("")}>
              Убрать фото
            </button>
          </>
        )}
        <button
          className="primary"
          disabled={!d || !(note.trim() || photo)}
          onClick={async () => {
            if (
              await run({
                action: "entry",
                day: d,
                note,
                photo: photo.split(",")[1],
              })
            ) {
              N("");
              P("");
            }
          }}
        >
          Сохранить запись
        </button>
      </section>
      <section className="card diary">
        <h2>Мои записи</h2>
        {!list.length && <p>На эту дату записей нет.</p>}
        {list.map((e) => (
          <article key={e.id}>
            {e.photo && <Photo id={e.id} />}
            <p>{e.note}</p>
            <button
              className="link"
              onClick={() =>
                remove === e.id ? run({ action: "delete", id: e.id }) : R(e.id)
              }
            >
              <Trash2 />
              {remove === e.id ? "Подтвердить удаление" : "Удалить"}
            </button>
          </article>
        ))}
        {[...new Set(v.entries.map((e) => e.day))]
          .sort()
          .reverse()
          .map((day) => (
            <button className="line" key={day} onClick={() => D(day)}>
              {DateTime.fromISO(day).toFormat("dd.MM.yyyy")}
              <ChevronRight />
            </button>
          ))}
      </section>
    </>
  );
}
export function Stats({ v, month }: { v: View; month: string }) {
  let done = 0,
    miss = 0,
    wait = 0;
  for (const [k, tasks] of Object.entries(v.plan))
    if (k.startsWith(month))
      for (const task of tasks)
        if (task.done) done++;
        else if (k.slice(0, 10) < v.today) miss++;
        else wait++;
  const percent = done + miss ? Math.round((done / (done + miss)) * 100) : 0;
  return (
    <>
      <div
        className="ring"
        style={{
          background:
            "conic-gradient(var(--accent) " + percent + "%,var(--soft) 0)",
        }}
      >
        <b>{done + miss ? percent + "%" : "—"}</b>
      </div>
      <h3>{done + miss ? "Выполнение плана" : "Пока нет данных"}</h3>
      {["Выполнено", "Пропущено", "Ожидается"].map((x, i) => (
        <div className="line" key={x}>
          <span className="grow">{x}</span>
          <b>{[done, miss, wait][i]}</b>
        </div>
      ))}
      <small>
        Процент учитывает только выполненные и пропущенные процедуры.
      </small>
    </>
  );
}
