import { neon } from '@neondatabase/serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

/** Any Drizzle Postgres database with our schema (Neon in prod, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: Db | undefined;

export function getDb(): Db {
  cached ??= drizzle(neon(process.env.DATABASE_URL!), { schema }) as unknown as Db;
  return cached;
}
