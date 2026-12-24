import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { readFileSync, mkdirSync } from "node:fs";
import { fresh, now, sync, type State } from "./core.ts";

type SQL = { query: (sql: string, args?: any[]) => Promise<{ rows: any[] }> };
export async function connect(
  path = "data/db",
  url = process.env.DATABASE_URL,
) {
  if (!url && path !== "memory://") mkdirSync(path, { recursive: true });
  const pool = url ? new Pool({ connectionString: url }) : null;
  const local = pool ? null : new PGlite(path);
  const db = (pool || local!) as SQL;

  const migration = readFileSync(new URL("./001.sql", import.meta.url), "utf8");
  for (const stmt of migration.split(";"))
    if (stmt.trim()) await db.query(stmt);
  async function transaction<T>(fn: (q: SQL) => Promise<T>) {
    if (local) return local.transaction((tx) => fn(tx as SQL));
    const client = await pool!.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  async function run<T>(
    owner: string,
    fn: (s: State, q: SQL) => Promise<T> | T,
    zone = "UTC",
    worker = false,
  ) {
    return transaction(async (q) => {
      if (!worker)
        await q.query(
          "INSERT INTO accounts(owner,state) VALUES($1,$2) ON CONFLICT DO NOTHING",
          [owner, JSON.stringify(fresh(zone))],
        );
      const row = (
        await q.query(
          "SELECT state FROM accounts WHERE owner=$1 " +
            (worker ? "AND wake<=$2 FOR UPDATE SKIP LOCKED" : "FOR UPDATE"),
          worker ? [owner, Date.now()] : [owner],
        )
      ).rows[0];
      if (!row) return;
      const s: State = row.state;
      const previous = JSON.stringify(s);
      sync(s);
      const result = await fn(s, q);
      const wake =
        s.clock !== undefined || s.blocked
          ? null
          : Math.min(
              +now(s).plus({ days: 1 }).startOf("day"),
              ...Object.values(s.jobs).map((j) => j.due),
              ...Object.values(s.timers),
            );
      const next = JSON.stringify(s);
      if (worker || next !== previous)
        await q.query("UPDATE accounts SET state=$2,wake=$3 WHERE owner=$1", [
          owner,
          next,
          wake,
        ]);
      return result;
    });
  }
  return {
    run,
    async due() {
      return (
        await db.query(
          "SELECT owner FROM accounts WHERE wake<=$1 ORDER BY wake LIMIT 100",
          [Date.now()],
        )
      ).rows.map((r) => String(r.owner));
    },
    async close() {
      if (local) await local.close();
      else await pool!.end();
    },
  };
}
export type Store = Awaited<ReturnType<typeof connect>>;
