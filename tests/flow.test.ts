import test from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import { connect } from "../server/db.ts";
import { appFor } from "../server/app.ts";
import {
  fresh,
  save,
  now,
  later,
  dispatch,
  fake,
  complete,
  timer,
  configure,
  sync,
} from "../server/core.ts";
import { forecast, warning, key, date, dose } from "../shared/rules.ts";
import sharp from "sharp";
import { sign } from "@tma.js/init-data-node";

test("Два фоновых обработчика забирают таймер только один раз", async () => {
  const db = await connect("memory://", "");
  const { app, tick } = appFor(db);
  try {
    await db.run("local", (state) => {
      const p = save(state, item, 90000);
      state.timers[p.id] = Date.now() - 1000;
    });
    await Promise.all([tick(),tick()]);
    await db.run("local", (s) => {
      assert.equal(s.chat.filter(m=>m.kind==="timer").length, 1);
      assert.equal(s.items[0].left, 90000);
      assert.deepEqual(s.timers, {});
    });
  } finally {
    await app.close();
    await db.close();
  }
});
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const item = {
  name: "Пенка",
  category: 0,
  type: "Пенка",
  pack: 2,
  cap: 150000,
  unit: "мл",
  days: [0, 3],
  slots: [0, 2],
  minutes: 15,
};
const monday = "2026-12-21";
function setup() {
  const s = fresh("Europe/Moscow");
  s.clock = +DateTime.fromISO(monday + "T08:00", { zone: s.settings.zone });
  const p = save(s, item, 90000);
  return { s, p, k: key(monday, 0) };
}
test("Параллельная отметка и перезапуск с таймером", async () => {
  const folder = mkdtempSync(join(tmpdir(), "care-test-"));
  let db = await connect(folder, "");
  const { s, p, k } = setup();
  await db.run("a", (state) => Object.assign(state, s));
  await Promise.all(
    [1, 2].map(() => db.run("a", (state) => complete(state, k, p.id))),
  );
  await db.run("a", (state) => {
    assert.equal(state.items[0].left, 88500);
    assert.equal(state.points, 1);
    assert.equal(state.plan[key(monday, 2)][0].done, undefined);
    assert.throws(() => save(state, item, 80000, p.id, p.version));
    timer(state, p.id, false);
  });
  await db.close();
  db = await connect(folder, "");
  await db.run("a", async (state) => {
    assert.equal(state.items[0].left, 88500);
    state.clock! += 900000;
    await dispatch(state, fake(state));
    await dispatch(state, fake(state));
    assert.deepEqual(
      state.chat.map((m) => m.kind),
      ["timer"],
    );
    timer(state, p.id, false);
    timer(state, p.id, true);
    state.clock! += 900000;
    await dispatch(state, fake(state));
    assert.equal(state.chat.length, 1);
  });
  await db.close();
});
test("Повтор, перенос и отмена", async () => {
  for (const mode of ["repeat", "later", "cancel", "done"]) {
    const { s, p, k } = setup();
    const second = save(s, { ...item, name: "Крем" }, 20000);
    const tick = () => dispatch(s, fake(s));
    await tick();
    assert.equal(s.chat.length, 1);
    complete(s, k, p.id);
    s.clock! += 7 * 60000;
    if (mode === "later" || mode === "cancel") later(s, k);
    if (mode === "cancel" || mode === "done") complete(s, k, second.id);
    s.clock! += 8 * 60000;
    await tick();
    assert.equal(s.chat.length, mode === "repeat" ? 2 : 1);
    s.clock! += 7 * 60000;
    await tick();
    s.clock! += 16 * 60000;
    await tick();
    assert.equal(s.chat.length, ["cancel", "done"].includes(mode) ? 1 : 2);
    if (s.chat[1])
      assert.deepEqual(
        s.chat[1].buttons.map((b) => b.text),
        ["✓ Крем", "Напомнить позже"],
      );
  }
});
test("Прогноз, пороги, архив и история", () => {
  const { s, p, k } = setup();
  save(s, { ...item, slots: [0] }, 4500, p.id, p.version);
  assert.equal(forecast(p, now(s), s.settings, s.plan).end, "2026-12-28");
  for (const [v, label] of [
    [20100, ""],
    [20000, "Осталось мало"],
    [10100, "Осталось мало"],
    [10000, "Заканчивается"],
    [0, "В архиве"],
  ] as const) {
    save(s, { ...item, cap: 100000 }, v, p.id, p.version);
    assert.equal(warning(p), label);
  }
  assert.equal(s.points, 0);
  assert.equal(s.plan[k], undefined);
  save(s, item, 1000, p.id, p.version);
  assert.equal(s.plan[k], undefined);
  complete(s, key(monday, 2), p.id);
  assert.equal(p.left, 0);
  s.clock! += 7 * 86400000;
  sync(s);
  assert.equal(Object.keys(s.plan).length, 1);
  assert.equal(dose({ ...p, unit: "%" }), 1000);
});
test("Будни, выходные, смена зоны, пропуски", async () => {
  const { s, p } = setup();
  save(s, { ...item, days: [4, 5] }, 90000, p.id, p.version);
  s.clock! += 4 * 86400000;
  await dispatch(s, fake(s));
  assert.equal(s.chat.length, 1);
  s.clock! += 86400000;
  await dispatch(s, fake(s));
  assert.equal(s.chat.length, 1);
  s.clock! += 3600000;
  await dispatch(s, fake(s));
  assert.equal(s.chat.length, 2);
  configure(s, { ...s.settings, zone: "Asia/Yekaterinburg" });
  await dispatch(s, fake(s));
  assert.equal(s.chat.length, 2);
  assert.equal(p.left, 90000);
  assert.equal(Object.keys(s.plan).length, 4);
});
test("HTTP, приватное фото, поддельный вход и чужие идентификаторы", async () => {
  const db = await connect("memory://", "");
  const { app } = appFor(db);
  const api = (payload: object) =>
    app.inject({
      method: "POST",
      url: "/api",
      headers: { host: "localhost" },
      payload,
    });
  const pic = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "pink" },
  })
    .png()
    .toBuffer();
  const a = (
    await api({
      action: "entry",
      note: "тест",
      day: monday,
      photo: pic.toString("base64"),
    })
  ).json();
  const id = a.entries[0].id;
  assert.equal(
    (await api({ action: "photo", id })).headers["content-type"],
    "image/webp",
  );
  for (const action of ["delete", "photo"])
    assert.equal((await api({ action, id, demo: true })).statusCode, 400);
  const b = (await api({ action: "read", demo: true })).json();
  assert.equal(
    (await api({ action: "save", id: b.items[0].id, item, left: 100 }))
      .statusCode,
    400,
  );
  assert.equal(
    (
      await api({
        action: "complete",
        group: key(b.today, 0),
        id: b.items[0].id,
      })
    ).statusCode,
    400,
  );
  await api({ action: "delete", id });
  assert.equal((await api({ action: "photo", id })).statusCode, 400);
  const prod = appFor(db, "1234:test", "https://example.org", true);
  assert.equal(
    (
      await prod.app.inject({
        method: "POST",
        url: "/api",
        payload: { action: "read", demo: true },
      })
    ).statusCode,
    401,
  );
  const auth = (id: number, age = 0) =>
    "tma " +
    sign(
      { user: { id, first_name: "Test", is_bot: false } },
      "1234:test",
      new Date(Date.now() - age),
    );
  const remote = (authorization: string, payload: object) =>
    prod.app.inject({
      method: "POST",
      url: "/api",
      headers: { authorization },
      payload,
    });
  assert.equal(
    (await remote(auth(10, 7200000), { action: "read" })).statusCode,
    401,
  );
  await db.run("10", () => {});
  const signed = await remote(auth(10), {
    action: "read",
    zone: "Asia/Yekaterinburg",
    demo: true,
  });
  assert.equal(signed.json().settings.zone, "Asia/Yekaterinburg");
  assert.equal(signed.json().local, false);
  assert.equal(
    (
      await remote(auth(10), {
        action: "entry",
        day: monday,
        note: "",
        photo: pic.toString("base64"),
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (await remote(auth(10), { action: "clock", time: null })).statusCode,
    400,
  );
  await prod.app.close();
  await app.close();
  await db.close();
});
