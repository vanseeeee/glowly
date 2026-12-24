import test from "node:test";
import assert from "node:assert/strict";
import { appFor, telegramBot } from "../server/app.ts";
import { connect } from "../server/db.ts";
import { sign } from "@tma.js/init-data-node";
import { save, dispatch, now } from "../server/core.ts";
import { date, key } from "../shared/rules.ts";

test("Приватная привязка, меню и кнопка бота с общей базой Mini App", async () => {
  const token = "12345:test";
  const bot = telegramBot(token);
  const calls: { method: string; payload: any }[] = [];
  bot.api.config.use(async (_, method, payload) => {
    calls.push({ method, payload });
    return {
      ok: true,
      result: (method === "getMe"
        ? {
            id: 12345,
            first_name: "glowly",
            username: "glowly_test_bot",
            is_bot: true,
          }
        : true) as any,
    };
  });
  await bot.init();
  const db = await connect("memory://", "");
  const remembered: string[] = [];
  const { app } = appFor(
    db,
    token,
    "https://example.org",
    true,
    { code: "once", remember: (id) => remembered.push(id) },
    bot,
  );
  try {
    const user = (id: number) => ({
      id,
      is_bot: false as const,
      first_name: "test",
    });
    const chat = (id: number) => ({
      id,
      type: "private" as const,
      first_name: "test",
    });
    const start = async (id: number, text: string) =>
      bot.handleUpdate({
        update_id: id,
        message: {
          date: 1234,
          message_id: 7,
          from: user(id),
          chat: chat(id),
          text,
          entities: [{ type: "bot_command", offset: 0, length: 6 }],
        },
      });
    await start(10, "/start");
    await start(10, "/start once");
    await start(11, "/start once");
    assert.deepEqual(remembered, ["10"]);
    assert.deepEqual(
      calls.map((c) => c.method),
      ["getMe", "setChatMenuButton", "sendMessage"],
    );
    assert.equal(
      calls[1].payload.menu_button.web_app.url,
      "https://example.org",
    );
    let data = "",
      period = "",
      pid = "";
    await db.run("10", async (s) => {
      const p = save(
        s,
        {
          name: "Пенка",
          category: 0,
          type: "Пенка",
          pack: 2,
          cap: 150000,
          unit: "мл",
          days: [0, 1, 2, 3, 4, 5, 6],
          slots: [0, 2],
          minutes: 0,
        },
        90000,
      );
      period = key(date(now(s)), 0);
      pid = p.id;
      s.clock = s.jobs[period].due;
      await dispatch(s, async (m) => {
        data = m.buttons[0].data;
        return 12;
      });
    });
    await bot.handleUpdate({
      update_id: 100,
      callback_query: {
        id: "click",
        chat_instance: "1",
        data,
        from: user(10),
        message: { message_id: 12, date: 1234, chat: chat(10) },
      },
    });
    assert(
      calls.some(
        (c) =>
          c.method === "editMessageText" && c.payload.text.includes("1 из 1"),
      ),
      JSON.stringify({ data, calls }),
    );
    const api = (id: number) =>
      app.inject({
        method: "POST",
        url: "/api",
        headers: {
          authorization: "tma " + sign({ user: user(id) }, token, new Date()),
        },
        payload: { action: "complete", group: period, id: pid },
      });
    assert.equal((await api(11)).statusCode, 401);
    const view = (await api(10)).json();
    assert.equal(view.items[0].left, 88500);
    assert.equal(view.points, 1);
  } finally {
    await app.close();
    await db.close();
  }
});
