import { existsSync } from "node:fs";
import { connect } from "./db.ts";
import { appFor } from "./app.ts";
if (existsSync(".env")) process.loadEnvFile();
const db = await connect();
const { app, bot, tick } = appFor(
  db,
  process.env.BOT_TOKEN,
  process.env.APP_URL,
  process.env.NODE_ENV === "production",
);
const address = await app.listen({
  port: Number(process.env.PORT || 3080),
  host: "127.0.0.1",
});
console.log("Календарь запущен", address);
let stopped = false;
async function loop() {
  try {
    await tick();
  } catch {
    console.error("Ошибка фоновой обработки");
  }
  if (!stopped) setTimeout(loop, 2000).unref();
}
void loop();
if (bot)
  void bot
    .start({timeout:25})
    .catch(() => console.error("Проверьте токен и подключение Telegram"));
async function close() {
  stopped = true;
  if (bot?.isRunning()) await bot.stop();
  await app.close();
  await db.close();
}
process.once("SIGINT", close);
process.once("SIGTERM", close);
