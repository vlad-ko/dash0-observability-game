// A synthetic scenario module for test/dash0-task-scenarios.test.mjs (#509 P9.0): one metrics batch with several points per
// metric, so the stamp is checked on every data point.
import { GRADER } from '../../lib/dash0-task/scenarios/kinds.mjs';

export const METRICS_ID = 'metrics-only';

export default Object.freeze({
  grader: GRADER.seeded,
  questions: Object.freeze({ code: 'code' }),
  link: Object.freeze({ target: 'metrics', filtered: true }),
  build({ seed, t0 }) {
    const points = (n) => Array.from({ length: n }, (_, i) => ({ value: i, timeMs: t0 + i }));
    return {
      batches: [{ signal: 'metrics', drafts: [{ name: 'game.a', type: 'gauge', points: points(3) }, { name: 'game.b', type: 'gauge', points: points(2) }] }],
      answers: { code: `code-${seed % 1000}` },
    };
  },
  grade: (question, value, { answers }) => (typeof value !== 'string' || value.trim() === '' ? 'inconclusive' : value.trim() === answers[question] ? 'pass' : 'fail'),
  normalise: (question, value) => String(value ?? '').trim().toLowerCase(),
});
