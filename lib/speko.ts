import { Speko } from '@spekoai/sdk';

let client: Speko | undefined;

export function getSpeko(): Speko {
  client ??= new Speko({ apiKey: process.env.SPEKO_API_KEY ?? '' });
  return client;
}

/** One routed LLM call that must answer with JSON. Retries once on unparseable output. */
export async function askJson<T>(system: string, user: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const { text } = await getSpeko().complete({
      systemPrompt: system,
      messages: [{ role: 'user', content: user }],
      // Lowest-latency route: scored 20/20 on scripts/eval-goal.ts (2026-11-30) and ~0.7 s vs spikes to 5 s.
      intent: { language: 'en', optimizeFor: 'latency' },
      temperature: 0,
    });
    try {
      return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as T;
    } catch (err) {
      if (attempt >= 1) throw err;
    }
  }
}

/** Live-call dependencies backed by the real Speko API. */
export function liveDeps() {
  const speko = getSpeko();
  return {
    getCall: (id: string) => speko.calls.get(id),
    sendMessage: (id: string, params: Parameters<Speko['calls']['sendMessage']>[1]) => speko.calls.sendMessage(id, params),
    askJson,
  };
}
