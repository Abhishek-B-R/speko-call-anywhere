import { COUNTRIES, LANGUAGE_NAMES } from './countries';
import type { calls, CallDetails, Outcome, Turn } from './db/schema';

export type ReceiptView = {
  id: string;
  placeName: string;
  country: string;
  language: string;
  kind: string;
  outcome: Outcome | null;
  summaryEn: string | null;
  details: CallDetails;
  durationSeconds: number | null;
  routes: Record<string, string>;
  turns: Turn[] | null;
  isOwner: boolean;
  canCancel: boolean;
  shareTranscript: boolean;
};

/** What a viewer may see of a call. Never includes the caller's own phone number. */
export function toReceiptView(call: typeof calls.$inferSelect, viewerId: string | null): ReceiptView {
  const isOwner = viewerId !== null && viewerId === call.userId;
  return {
    id: call.id,
    placeName: call.placeName,
    country: COUNTRIES[call.country]?.name ?? call.country,
    language: LANGUAGE_NAMES[call.language] ?? call.language,
    kind: call.kind,
    outcome: call.outcome,
    summaryEn: call.summaryEn,
    details: isOwner ? (call.details ?? {}) : withoutName(call.details ?? {}),
    durationSeconds: call.endedAt ? Math.round((call.endedAt.getTime() - call.createdAt.getTime()) / 1000) : null,
    routes: call.routes ?? {},
    turns: isOwner || call.shareTranscript ? call.turns : null,
    isOwner,
    canCancel: isOwner && call.kind === 'booking' && call.outcome === 'booked',
    shareTranscript: call.shareTranscript,
  };
}

const withoutName = ({ name: _name, ...rest }: CallDetails): CallDetails => rest;

export const OUTCOME_LABEL: Record<Outcome, string> = {
  booked: 'Booked',
  answered: 'Answered',
  not_available: 'Not available',
  callback: 'Asked to call back',
  needs_phone: 'Needed a phone number',
  declined: 'Declined',
  no_answer: 'No answer',
};
