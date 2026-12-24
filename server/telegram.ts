import { randomUUID, randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { connect } from "./db.ts";
import { appFor, telegramBot, type Pairing } from "./app.ts";
import { tunnel, checkRoute } from "./tunnel.ts";
import { rules } from "../shared/rules.ts";
import { sign } from "@tma.js/init-data-node";
import assert from "node:assert/strict";

const probe = process.argv.includes("--check");
let stage = "START";
async function launch() {
  const input = createInterface({ input: process.stdin, terminal: false });
  const token = probe
    ? "111:" + randomBytes(32).toString("hex")
    : String((await input[Symbol.asyncIterator]().next()).value ?? "").trim();
  if (!/^\d+:[\w-]{25,}$/.test(token)) throw Error();
  const bot = telegramBot(token);
  stage = "AUTH";
  if (!probe) {
    await bot.init();
    stage = "WEBHOOK";
    if ((await bot.api.getWebhookInfo()).url) throw Error();
  }
  stage = "STORAGE";
  const base = "data/telegram-" + token.split(":")[0];
  if (!probe) mkdirSync(base, { recursive: true });
  const db = await connect(probe ? "memory://" : base + "/db", "");
  const path = base + "/owner";
  const pairing: Pairing = {
    owner: probe
      ? "324"
      : existsSync(path)
        ? readFileSync(path, "utf8").trim()
        : undefined,
    code: randomBytes(24).toString("base64url"),
    remember(owner) {
      writeFileSync(path, owner, { flag: "wx" });
      console.log("PAIRED");
    },
  };
  let address = "";
  const { app, tick } = appFor(db, token, () => address, true, pairing, bot);
  const health = randomUUID();
  if (probe)
    app.addHook("onResponse", async (req, res) => {
      console.log(
        req.url.split("/")[1],
        res.statusCode,
        res.getHeader("content-length"),
      );
    });
  app.get("/health/" + health, () => health);
  const local = await app.listen({ host: "127.0.0.1", port: 0 });
  stage = "TUNNEL";
  const active = await tunnel(Number(new URL(local).port));
  address = active.url;
  await checkRoute(address, health);
  if (probe) {
    const headers = { "Content-Type": "application/json" };
    const request = (auth: string) =>
      fetch(address + "/api", {
        method: "POST",
        headers: { ...headers, Authorization: "tma " + auth },
        body: JSON.stringify({ action: "read", demo: true }),
        signal: AbortSignal.timeout(10000),
      });
    stage = "AUTH_CHECK";
    const checkAuth = async () => {
      assert.equal((await request("invalid")).status, 401);
      const auth = (id: number) =>
        sign(
          { user: { id, is_bot: false, first_name: "Test" } },
          token,
          new Date(),
        );
      assert.equal((await request(auth(12))).status, 401);
      const result = await request(auth(324));
      assert.equal(result.status, 200);
      assert.equal((await result.json()).local, false);
    };
    stage = "WEB_CHECK";
    const homepage = await fetch(address + "/", {
      signal: AbortSignal.timeout(18000),
    });
    const html = await homepage.text();
    console.log(
      "HTML",
      homepage.status,
      html.length,
      html.match(/<title>(.*?)<\/title>/)?.[1],
    );
    assert(html.includes("<title>" + rules.title + "</title>"));
    const assets = Array.from(
      html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g),
      (m) => m[1],
    );
    assert(assets.length);
    for (const asset of assets) {
      const script = await fetch(address + asset, {
        headers: {
          Connection: "close",
          "User-Agent":
            "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36",
        },
        signal: AbortSignal.timeout(14000),
      });
      console.log("got headers", script.status);
      const data = await script.text();
      console.log(
        asset,
        script.status,
        script.headers.get("content-encoding"),
        data.length,
      );
      assert.equal(script.status, 200);
      assert.equal(data, readFileSync("dist" + asset, "utf8"));
    }
    await checkAuth();
    active.stop();
    await app.close();
    await db.close();
    console.log("HTTPS, UI, authorization, account isolation OK");
    process.exit(0);
  }
  stage = "TELEGRAM";
  let stopping = false;
  async function close() {
    if (stopping) return;
    stopping = true;
    active.stop();
    if (bot.isRunning()) await bot.stop();
    await app.close();
    await db.close();
    process.exit(0);
  }
  input.on("line", () => void close());
  input.on("close", () => void close());
  process.once("SIGINT", () => void close());
  active.child.once("exit", () => {
    if (!stopping) {
      console.log("ERROR TUNNEL");
      void close();
    }
  });
  if (pairing.owner)
    await bot.api.setChatMenuButton({
      chat_id: Number(pairing.owner),
      menu_button: {
        type: "web_app",
        text: rules.title,
        web_app: { url: address },
      },
    });
  async function loop() {
    while (!stopping) {
      try {
        await tick();
      } catch {
        console.log("RETRY");
      }
      await wait(2000);
    }
  }
  void loop();
  await bot.start({
    timeout: 25,
    onStart: (info) => {
      console.log(
        "READY https://t.me/" +
          info.username +
          (pairing.owner ? "" : "?start=" + pairing.code),
      );
    },
  });
}
launch().catch((error) => {
  if (probe) console.log(error.name, error.code, error.cause?.code);
  console.log("ERROR " + (error?.error_code === 401 ? "TOKEN" : stage));
  process.exit(1);
});
