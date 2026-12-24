import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { validate, parse } from "@tma.js/init-data-node";
import { Bot, InlineKeyboard } from "grammy";
import { Agent } from "node:https";
import sharp from "sharp";
import { DateTime, IANAZone } from "luxon";
import { z } from "zod";
import { rules, type Message } from "../shared/rules.ts";
import {
  now,
  save,
  complete,
  callback,
  compose,
  fake,
  dispatch,
  view,
  timer,
  need,
  id,
  sync,
  daySchema,
  configure,
  type State,
} from "./core.ts";
import type { Store } from "./db.ts";
import { seed } from "./demo.ts";

export type Pairing = {
  owner?: string;
  code: string;
  remember: (owner: string) => void;
};
export function telegramBot(token: string, proxy = process.env.TELEGRAM_PROXY) {
  const agent = proxy
    ? new Agent({ keepAlive: true, proxyEnv: { HTTPS_PROXY: proxy } })
    : undefined;
  return new Bot(token, {
    client: {
      timeoutSeconds: 45,
      ...(agent ? { baseFetchConfig: { agent } } : {}),
    },
  });
}
export function appFor(
  db: Store,
  token = "",
  address: string | (() => string) = "",
  production = false,
  pairing?: Pairing,
  client?: Bot,
) {
  const url = () => (typeof address === "string" ? address : address());
  const local = !token && !production;
  need(
    local ||
      (token &&
        (typeof address === "function" || address.startsWith("https://"))),
    "Укажите BOT_TOKEN и APP_URL (HTTPS)",
  );
  const bot = token ? (client ?? telegramBot(token)) : null;
  const app = Fastify({ logger: false, bodyLimit: 8 * 1024 * 1024 });
  const keyboard = (m: Message) => {
    const kb = new InlineKeyboard();
    for (const b of m.buttons) kb.text(b.text, b.data).row();
    return kb.webApp("Открыть календарь", url());
  };
  function deliver(owner: string, s: State) {
    return bot
      ? async (m: Message) =>
          (
            await bot.api.sendMessage(Number(owner), m.text, {
              reply_markup: keyboard(m),
            })
          ).message_id
      : fake(s);
  }
  async function refresh(owner: string, s: State) {
    for (const [i, m] of s.chat.entries()) {
      if (!m.group || !m.group.startsWith(now(s).toISODate()!)) continue;
      const next = compose(s, m.group, m.kind, m.id);
      if (
        JSON.stringify(next.buttons) === JSON.stringify(m.buttons) &&
        m.text === next.text
      )
        continue;
      if (bot)
        try {
          await bot.api.editMessageText(Number(owner), m.id, next.text, {
            reply_markup: keyboard(next),
          });
        } catch {
          continue;
        }
      s.chat[i] = next;
    }
  }
  if (bot) {
    bot.command(["start", "calendar"], async (ctx) => {
      if (ctx.chat.type !== "private") return;
      const owner = String(ctx.from!.id);
      if (
        pairing &&
        !pairing.owner &&
        ctx.match === pairing.code &&
        pairing.code
      ) {
        pairing.remember(owner);
        pairing.owner = owner;
        pairing.code = "";
      }
      if (pairing && pairing.owner !== owner) return;
      await db.run(String(ctx.from!.id), (s) => {
        s.blocked = false;
      });
      await ctx.api.setChatMenuButton({
        chat_id: ctx.chat.id,
        menu_button: {
          type: "web_app",
          text: rules.title,
          web_app: { url: url() },
        },
      });
      await ctx.reply(
        rules.title +
          " 🌸\n\nДобавьте средство и выберите дни ухода. Я напомню о процедурах, а отметить каждую можно прямо в этом чате.",
        {
          reply_markup: new InlineKeyboard().webApp("Открыть календарь", url()),
        },
      );
    });
    bot.on("callback_query:data", async (ctx) => {
      const owner = String(ctx.from.id);
      try {
        need(ctx.chat?.type === "private" && ctx.chat.id === ctx.from.id);
        need(!pairing || pairing.owner === owner);
        await db.run(owner, async (s) => {
          callback(
            s,
            ctx.callbackQuery.data,
            ctx.callbackQuery.message!.message_id,
          );
          await refresh(owner, s);
        });
        await ctx.answerCallbackQuery({
          text: ctx.callbackQuery.data.startsWith("l:")
            ? "Напомню позже"
            : "Готово",
        });
      } catch {
        await ctx.answerCallbackQuery({
          text: "Откройте календарь и проверьте актуальный план",
        });
      }
    });
    bot.catch(() => console.error("Не удалось обработать событие Telegram"));
  }
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff");
    if (
      local &&
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || "")
    )
      return reply.code(403).send();
    if (
      local &&
      req.headers.origin &&
      !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin)
    )
      return reply.code(403).send();
  });
  app.setErrorHandler((e: any, _, reply) =>
    reply.code(400).send({
      error:
        e instanceof z.ZodError
          ? "Проверьте поля и порядок времени"
          : /^[А-ЯЁ]/.test(e.message)
            ? e.message
            : "Не удалось обработать запрос",
    }),
  );
  app.post("/api", async (req, reply) => {
    const a = req.body as Record<string, any>;
    let owner = "local";
    if (local) {
      if (a.demo === true) owner = "demo";
    } else
      try {
        const raw = String(req.headers.authorization || "").replace(
          /^tma /,
          "",
        );
        validate(raw, token, { expiresIn: 3600 });
        const data = parse(raw);
        need(data.user?.id && +data.auth_date <= Date.now() + 30000);
        owner = String(data.user.id);
        need(!pairing || pairing.owner === owner);
      } catch {
        return reply
          .code(401)
          .send({ error: "Откройте приложение заново через Telegram" });
      }
    const zone =
      typeof a.zone === "string" &&
      a.zone.includes("/") &&
      IANAZone.isValidZone(a.zone)
        ? a.zone
        : "UTC";
    const result = await db.run(
      owner,
      async (s, q) => {
        if (!s.deviceSeen) {
          if (!s.moves.length) s.settings.zone = zone;
          s.deviceSeen = true;
          sync(s);
        }
        if (!s.moves.length && owner === "demo") seed(s);
        if (a.action === "photo") {
          need(local && s.entries.some((e) => e.id === a.id && e.photo));
          const file = (
            await q.query(
              "SELECT content FROM photos WHERE owner=$1 AND id=$2",
              [owner, a.id],
            )
          ).rows[0];
          need(file);
          return Buffer.from(file.content);
        }
        switch (a.action) {
          case "read":
            break;
          case "save":
            save(s, a.item, a.left, a.id, a.version);
            break;
          case "complete":
            complete(s, a.group, a.id);
            break;
          case "timer":
            timer(s, a.id, a.cancel === true);
            break;
          case "settings":
            configure(s, a.settings);
            break;
          case "button":
            need(local);
            callback(s, a.data, a.mid);
            break;
          case "clock": {
            need(local);
            if (a.time === null) delete s.clock;
            else {
              const target = DateTime.fromISO(z.string().parse(a.time), {
                zone: s.settings.zone,
              });
              need(
                target.isValid && Math.abs(target.diffNow("days").days) <= 370,
                "Выберите дату в пределах года",
              );
              s.clock = +target;
            }
            sync(s);
            break;
          }
          case "entry": {
            const note = z.string().trim().max(800).parse(a.note);
            const day = daySchema.parse(a.day);
            need(note || a.photo, "Введите заметку или добавьте фото");
            const entry = { id: id(), day, note, photo: !!a.photo };
            if (a.photo) {
              need(local, "Фото доступны только локально");
              const bytes = Buffer.from(z.string().parse(a.photo), "base64");
              need(bytes.length <= rules.photoBytes, "Размер фото до 5 МБ");
              const decoder = sharp(bytes, { limitInputPixels: 24000000 });
              const meta = await decoder.metadata();
              need(
                ["png", "jpeg", "webp"].includes(meta.format || ""),
                "Выберите JPEG, PNG или WebP",
              );
              const clean = await decoder
                .rotate()
                .resize({
                  width: 1600,
                  height: 1600,
                  fit: "inside",
                  withoutEnlargement: true,
                })
                .webp()
                .toBuffer();
              await q.query("INSERT INTO photos VALUES($1,$2,$3)", [
                owner,
                entry.id,
                clean,
              ]);
            }
            s.entries.unshift(entry);
            break;
          }
          case "delete": {
            need(s.entries.some((e) => e.id === a.id));
            await q.query("DELETE FROM photos WHERE owner=$1 AND id=$2", [
              owner,
              a.id,
            ]);
            s.entries = s.entries.filter((e) => e.id !== a.id);
            break;
          }
          default:
            need(false);
        }
        if (a.action !== "read") await refresh(owner, s);
        if (local) await dispatch(s, fake(s));
        return view(
          s,
          a.action === "clock" || a.action === "settings"
            ? ""
            : z
                .string()
                .regex(/^(\d{4}-\d{2})?$/)
                .parse(a.month || ""),
          local,
        );
      },
      zone,
    );
    if (Buffer.isBuffer(result)) reply.type("image/webp");
    return result;
  });
  if (existsSync("dist"))
    app.register(fastifyStatic, { root: resolve("dist"), preCompressed: true });
  async function tick() {
    for (const owner of await db.due()) {
      if (local !== ["demo", "local"].includes(owner)) continue;
      if (pairing && pairing.owner !== owner) continue;
      await db.run(
        owner,
        async (s) => dispatch(s, deliver(owner, s)),
        "UTC",
        true,
      );
    }
  }
  return { app, bot, tick };
}
