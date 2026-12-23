// One small connection pool per server process. It holds connections only, never user data.
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.ts";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

let opening: Promise<{ db: Db; pool: pg.Pool }> | undefined;

async function open() {
  // Deployed: a short-lived IAM token over verified TLS. Local: the Docker backend.
  const config = await createDatabaseConnector().pgConfig();
  const pool = new pg.Pool({ ...config, max: 4 });
  pool.on("error", (error) => console.error("idle database connection failed:", error.message));
  return { db: drizzle({ client: pool, schema }), pool };
}

export async function getDb(): Promise<Db> {
  opening ??= open().catch((error) => {
    opening = undefined; // let the next request retry instead of caching a failure
    throw error;
  });
  return (await opening).db;
}

export async function closeDb(): Promise<void> {
  if (!opening) return;
  await (await opening).pool.end();
  opening = undefined;
}
