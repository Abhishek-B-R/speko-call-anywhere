import { Pool } from '@neondatabase/serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';

/** Any Drizzle Postgres database with our schema (Neon in prod, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: Db | undefined;

// The WebSocket pool (not neon-http) because reserveCall needs a real transaction.
export function getDb(): Db {
  cached ??= drizzle(new Pool({ connectionString: process.env.DATABASE_URL }), { schema }) as unknown as Db;
  return cached;
}
