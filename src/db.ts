import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/schema";

// Supabase Postgres (via Supavisor pooler) using postgres-js.
// DATABASE_URL should be the pooled connection string, e.g.:
// postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
//
// Lazy singleton: don't connect at import time so `next build` can run
// without DATABASE_URL (e.g. in CI). The connection is created on first use.

let _db: PostgresJsDatabase<typeof schema> | null = null;

function getDb(): PostgresJsDatabase<typeof schema> {
  if (_db) return _db;

  const url = process.env.DATABASE_URL;
  if (!url || typeof url !== "string") {
    throw new Error(
      "DATABASE_URL is not set. Add your Supabase pooled connection string to .env.local (local) or Vercel project env vars (production).",
    );
  }

  // prepare: false is required for Supavisor transaction mode (port 6543).
  // max: 1 keeps serverless-friendly connection usage on Vercel.
  const client = postgres(url, { prepare: false, max: 1 });
  _db = drizzle(client, { schema });
  return _db;
}

// Proxy so existing `import { db }` call sites keep working unchanged,
// while deferring the actual connection until the first query.
export const db = new Proxy({} as PostgresJsDatabase<typeof schema>, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance as object, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
