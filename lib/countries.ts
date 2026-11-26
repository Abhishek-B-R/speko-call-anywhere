/**
 * Countries we call. `ratePerMin` is the worst ordinary (fixed or mobile) telephony
 * rate from docs.speko.ai/concepts/call-rates (2026-10-27), so the cost ceiling holds
 * whichever line a business uses. Countries over $0.15/min are left out.
 * The first language is the default for the call.
 */
export const COUNTRIES: Record<string, { name: string; languages: string[]; ratePerMin: number }> = {
  JP: { name: 'Japan', languages: ['ja-JP'], ratePerMin: 0.0893 },
  KR: { name: 'South Korea', languages: ['ko-KR'], ratePerMin: 0.0729 },
  MX: { name: 'Mexico', languages: ['es-MX'], ratePerMin: 0.0471 },
  DE: { name: 'Germany', languages: ['de-DE'], ratePerMin: 0.0748 },
  IN: { name: 'India', languages: ['hi-IN', 'en-IN'], ratePerMin: 0.0569 },
  BR: { name: 'Brazil', languages: ['pt-BR'], ratePerMin: 0.0326 },
  TH: { name: 'Thailand', languages: ['th-TH'], ratePerMin: 0.1379 },
  NL: { name: 'Netherlands', languages: ['nl-NL'], ratePerMin: 0.0682 },
  ID: { name: 'Indonesia', languages: ['id-ID'], ratePerMin: 0.1189 },
};

/** Never called, whatever the rate: US rules on AI-voice calls. */
export const BLOCKED_COUNTRIES = new Set(['US', 'CA']);

export const LANGUAGE_NAMES: Record<string, string> = {
  'ja-JP': 'Japanese',
  'ko-KR': 'Korean',
  'es-MX': 'Spanish',
  'de-DE': 'German',
  'hi-IN': 'Hindi',
  'en-IN': 'English',
  'pt-BR': 'Portuguese',
  'th-TH': 'Thai',
  'nl-NL': 'Dutch',
  'id-ID': 'Indonesian',
};
