import type { AdapterAccountType } from 'next-auth/adapters';
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Auth.js tables (shape required by @auth/drizzle-adapter).
export const users = pgTable('user', {
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text('name'),
  email: text('email').unique(),
  emailVerified: timestamp('emailVerified', { mode: 'date' }),
  image: text('image'),
});

export const accounts = pgTable(
  'account',
  {
    userId: text('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').$type<AdapterAccountType>().notNull(),
    provider: text('provider').notNull(),
    providerAccountId: text('providerAccountId').notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: text('token_type'),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: text('session_state'),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable('session', {
  sessionToken: text('sessionToken').primaryKey(),
  userId: text('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
});

export const verificationTokens = pgTable(
  'verificationToken',
  {
    identifier: text('identifier').notNull(),
    token: text('token').notNull(),
    expires: timestamp('expires', { mode: 'date' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

export type CallKind = 'question' | 'booking' | 'cancel';
export type CallStatus = 'dialing' | 'live' | 'ended';
export type Outcome =
  | 'booked'
  | 'answered'
  | 'not_available'
  | 'callback'
  | 'needs_phone'
  | 'declined'
  | 'no_answer';

export type Turn = {
  id: string;
  speaker: 'agent' | 'business';
  text: string;
  en: string | null;
  final: boolean;
  at: string;
};

export type CallDetails = {
  date?: string;
  time?: string;
  partySize?: number;
  name?: string;
  answer?: string;
};

export const calls = pgTable('calls', {
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  spekoCallId: text('spekoCallId').unique(), // Speko session id, set once dialed
  userId: text('userId').notNull(),
  placeId: text('placeId').notNull(),
  placeName: text('placeName').notNull(),
  placePhone: text('placePhone').notNull(),
  country: text('country').notNull(),
  language: text('language').notNull(),
  kind: text('kind').$type<CallKind>().notNull(),
  parentCallId: text('parentCallId'),
  task: text('task').notNull(),
  callerPhone: text('callerPhone'),
  status: text('status').$type<CallStatus>().notNull(),
  outcome: text('outcome').$type<Outcome>(),
  summaryEn: text('summaryEn'),
  details: jsonb('details').$type<CallDetails>(),
  turns: jsonb('turns').$type<Turn[]>().notNull().default([]),
  steerCount: integer('steerCount').notNull().default(0),
  wrapUpSent: boolean('wrapUpSent').notNull().default(false),
  reservedUsd: numeric('reservedUsd').notNull(),
  costUsd: numeric('costUsd'),
  routes: jsonb('routes').$type<Record<string, string>>(),
  shareTranscript: boolean('shareTranscript').notNull().default(false),
  idempotencyKey: text('idempotencyKey').notNull().unique(),
  createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
  endedAt: timestamp('endedAt', { mode: 'date' }),
});

export const blocklist = pgTable('blocklist', {
  phone: text('phone').primaryKey(),
  reason: text('reason').notNull(),
  createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
});

export const refusals = pgTable('refusals', {
  id: serial('id').primaryKey(),
  userId: text('userId').notNull(),
  text: text('text').notNull(),
  reason: text('reason').notNull(),
  createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
});
