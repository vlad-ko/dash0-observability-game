// A synthetic scenario module for test/dash0-task-scenarios.test.mjs (#509 P9.0): two signals (logs and traces), a seeded
// grader and a filtered link. It proves the registry shape and the central stamping without a real task using them.
import { GRADER } from '../../lib/dash0-task/scenarios/kinds.mjs';

export const TWO_SIGNALS_ID = 'two-signals';

export default Object.freeze({
  grader: GRADER.seeded,
  questions: Object.freeze({ code: 'code' }),
  link: Object.freeze({ target: 'traces', filtered: true }),
  build({ seed, t0 }) {
    return {
      batches: [
        { signal: 'traces', drafts: [{ traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), name: 'two.signals', startMs: t0, endMs: t0 + 5 }] },
        { signal: 'logs', drafts: [{ timeMs: t0, severity: 'info', body: 'two signals' }] },
      ],
      answers: { code: `code-${seed % 1000}` },
    };
  },
  grade: (question, value, { answers }) => (typeof value !== 'string' || value.trim() === '' ? 'inconclusive' : value.trim() === answers[question] ? 'pass' : 'fail'),
  normalise: (question, value) => String(value ?? '').trim().toLowerCase(),
});
