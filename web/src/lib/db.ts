/**
 * db.ts: the web app's connection to PostgreSQL.
 *
 * Uses postgres.js: queries are written as real SQL in tagged templates,
 *   await sql`SELECT * FROM users WHERE id = ${id}`
 * and every ${value} is sent as a separate parameter, never pasted into the
 * SQL text, so SQL injection is impossible by construction.
 *
 * "server-only" makes the build fail if a browser-side component ever imports
 * this file, so database code and credentials can't leak into the browser.
 */
import "server-only";
import postgres from "postgres";

// One connection pool for the whole server process. In development, Next.js
// reloads modules on every save; keeping the pool on globalThis stops each
// reload from opening a new pool until PostgreSQL runs out of connections.
const globalForDb = globalThis as unknown as { sql?: postgres.Sql };

export const sql =
  globalForDb.sql ??
  postgres(process.env.DATABASE_URL!, {
    max: 10, // at most 10 connections from the web app
    idle_timeout: 30, // close connections unused for 30 s
  });

if (process.env.NODE_ENV !== "production") globalForDb.sql = sql;
