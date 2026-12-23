// Where rankings come from (PRD 6.4), for main.ts and run-once.ts. In production the fakes are switched
// off (null): invented ranks must never reach a real client's report. A missing setting fails only the
// ranking job that needs it, not every other job of the worker.
import { dataForSeoFromEnv, serpConsoleFromEnv, type DataForSeoClient, type SerpConsoleClient } from '@opshub/integrations';
import { env as workerEnv } from './env';

export function rankSources(env: Partial<typeof workerEnv> = workerEnv): { dataForSeo: DataForSeoClient | null; serpConsole: SerpConsoleClient | null } {
  const production = env.NODE_ENV === 'production';
  let dataForSeo: DataForSeoClient | null;
  try {
    dataForSeo = dataForSeoFromEnv(env);
  } catch (err) {
    const error = err instanceof Error ? err.message : 'The rank source is not set up';
    dataForSeo = { mode: 'live', rank: async () => ({ ok: false, retryable: false, error }) };
  }
  let serpConsole: SerpConsoleClient | null;
  try {
    serpConsole = serpConsoleFromEnv(env);
  } catch (err) {
    serpConsole = { mode: 'live', finishedRuns: () => Promise.reject(err) };
  }
  return {
    dataForSeo: production && dataForSeo.mode === 'fake' ? null : dataForSeo,
    serpConsole: production && serpConsole.mode === 'fake' ? null : serpConsole,
  };
}
