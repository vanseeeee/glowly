import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

export async function tunnel(port: number) {
  const env = { ...process.env };
  if (env.TELEGRAM_PROXY) {
    env.HTTPS_PROXY = env.TELEGRAM_PROXY;
    env.NO_PROXY = "localhost,127.0.0.1,::1";
    env.NODE_USE_ENV_PROXY = "1";
  }
  delete env.BOT_TOKEN;
  delete env.DATABASE_URL;
  const child = spawn(
    process.execPath,
    ["server/tunnel-client.cjs", String(port)],
    { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  const stop = () => {
    if (child.exitCode === null) child.kill();
  };
  process.once("exit", stop);
  const url = await new Promise<string>((ok, fail) => {
    const timeout = setTimeout(() => {
      stop();
      fail(Error("timeout"));
    }, 30000);
    child.once("error", () => {
      clearTimeout(timeout);
      fail(Error("spawn"));
    });
    child.once("exit", () => {
      clearTimeout(timeout);
      fail(Error("exit"));
    });
    let log = "";
    function parse(chunk: Buffer) {
      log = (log + chunk.toString()).slice(-4000);
      const url = log.match(/https:\/\/[a-z0-9-]+\.tunnelmole\.net/)?.[0];
      if (url) {
        clearTimeout(timeout);
        ok(url);
        child.stdout.off("data", parse);
        child.stdout.resume();
        log = "";
      }
    }
    child.stdout.on("data", parse);
    if (process.argv.includes("--check")) {
      child.stdout.on("data", (b) => {
        if (/^(Transport|Closed): \d+\s*$/.test(String(b)))
          console.log(String(b));
      });
      child.stderr.on("data", (b) =>
        console.log(
          String(b)
            .replace(/(https?:\/\/)[^\s]+/g, "[host]")
            .slice(0, 250),
        ),
      );
    } else child.stderr.resume();
  });
  return { url, child, stop };
}

export async function checkRoute(url: string, key: string) {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const r = await fetch(url + "/health/" + key, {
        signal: AbortSignal.timeout(4500),
        redirect: "error",
        headers: {
          "user-agent":
            "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36",
        },
      });
      if (r.status === 200 && (await r.text()) === key) return;
    } catch {}
    await wait(1200);
  }
  throw Error("Нет ответа через HTTPS");
}
