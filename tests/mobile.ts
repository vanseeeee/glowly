import { chromium } from "playwright";
import { DateTime } from "luxon";
import { appFor } from "../server/app.ts";
import { connect } from "../server/db.ts";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("screens", { recursive: true });
const db = await connect("memory://", "");
const { app } = appFor(db);
const address = await app.listen({ port: 0, host: "127.0.0.1" });
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({
    locale: "ru-RU",
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  page.setDefaultTimeout(4500);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const snap = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(430);
    await page.screenshot({ path: "screens/" + name + ".png" });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      name,
    );
    assert.equal(
      await page.evaluate(() => {
        const d = document.querySelector("dialog[open]");
        return !!d && d.scrollWidth > d.clientWidth;
      }),
      false,
      name,
    );
  };
  await page.goto(address);
  await page.locator(".empty").waitFor();
  await snap("empty");
  await page.setViewportSize({ width: 404, height: 620 });
  await snap("telegram-compact");
  const cta = await page.locator(".empty .primary").boundingBox();
  const nav = await page.locator("nav").boundingBox();
  assert(
    cta && nav && cta.y + cta.height <= nav.y,
    "Кнопка добавления закрыта нижним меню",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Добавить средство");
  await page
    .getByPlaceholder("Например, пенка")
    .fill("Пенка для чувствительной кожи с очень длинным названием");
  await page.setViewportSize({ width: 320, height: 395 });
  await snap("keyboard");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByLabel("Остаток, %").fill("60");
  await page.locator(".slider").scrollIntoViewIfNeeded();
  await snap("slider");
  await click("Вечер");
  await snap("edit");
  await page.locator("dialog .primary").click();
  await page.locator(".routine").first().waitFor();
  await page.locator(".mark").first().click();
  await page.locator(".checked").first().waitFor();
  await page.reload();
  await page
    .getByText(/88,5 мл/)
    .first()
    .waitFor();
  await snap("long");
  await click("Статистика");
  await page.locator(".ring").waitFor();
  await click("Дневник кожи");
  await page.locator("textarea").fill("Тестовая запись");
  await click("Сохранить запись");
  await page.getByText("Тестовая запись", { exact: true }).waitFor();
  await click("Удалить");
  await click("Подтвердить удаление");
  await page.getByText("На эту дату записей нет.").waitFor();
  await page.goto(address + "/?demo");
  await page.locator(".routine").first().waitFor();
  for (const width of [320, 390, 430, 1120]) {
    await page.setViewportSize({ width, height: width === 320 ? 680 : 860 });
    await snap("calendar-" + width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Профиль и настройки");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator('input[type="time"]').last().scrollIntoViewIfNeeded();
    await snap("time-" + width);
  }
  const fill = () =>
    page
      .locator(".theme-sample .liquid")
      .first()
      .evaluate((el) => getComputedStyle(el).fill);
  const rose = await fill();
  await click("Ирис");
  await snap("iris");
  const iris = await fill();
  await click("Мята");
  await snap("mint");
  assert.equal(new Set([rose, iris, await fill()]).size, 3);
  await click("Закрыть");
  await page.locator('html[data-theme="rose"]').waitFor();
  await click("Профиль и настройки");
  await click("Мята");
  await click("Сохранить");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.reload();
  await page.locator('html[data-theme="mint"]').waitFor();
  await click("Новое средство");
  await page.locator(".slider").scrollIntoViewIfNeeded();
  await snap("mint-editor");
  await click("Закрыть");
  await click("Профиль и настройки");
  await click("Тёмная");
  await click("Сохранить");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.locator("html.dark").waitFor();
  await snap("dark");
  await click("Косметичка");
  await snap("bag");
  await click("Закрыть");
  await click("Чат бота");
  await snap("chat");
  await click("Закрыть");
  await page.goto(address);
  await page.locator(".routine").first().waitFor();
  await click("Чат бота");
  const monday = DateTime.now().plus({ weeks: 1 }).startOf("week").toISODate();
  await page.locator("input[type=datetime-local]").fill(monday + "T08:00");
  await click("Установить");
  await page.getByText("Утренний уход · 0 из 1").waitFor();
  await page.getByRole("button", { name: /✓ Пенка/ }).click();
  await page.getByText("Утренний уход · 1 из 1").waitFor();
  await click("+15 мин");
  await page.getByText(/08:15/).first().waitFor();
  assert.equal(await page.locator(".bubble").count(), 2);
  await click("Закрыть");
  await page.getByText(/87 мл/).first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Проверены размеры, ввод, отметка, перезагрузка, дневник, тема, чат.",
  );
} finally {
  await browser.close();
  await app.close();
  await db.close();
}
