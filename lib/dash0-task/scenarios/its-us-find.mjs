// The seeded task of the `its-us` boss (#509): the incident of lib/incident-lab.mjs, built from the seed and sent as spans;
// the answers are read from those same spans. SERVER ONLY. Drafts only: lib/dash0-task/scenario.mjs stamps and encodes.
import { answersFrom, buildIncident, gradeAnswer, normaliseAnswer, QUESTION } from '../../incident-lab.mjs';
import { GRADER, SIGNAL } from './kinds.mjs';

export default Object.freeze({
  grader: GRADER.seeded,
  questions: QUESTION,
  // The boss link is the unfiltered Trace Explorer: the player finds their own trace by game.attempt.id (the step says so).
  link: Object.freeze({ target: 'traces', filtered: false }),
  build({ seed, t0 }) {
    const { spans } = buildIncident(seed, { now: () => t0 }); // throws on a bad seed
    return { batches: [{ signal: SIGNAL.traces, drafts: spans }], answers: answersFrom(spans) };
  },
  grade: (question, value, { batches }) => gradeAnswer(batches[0].drafts, question, value),
  normalise: normaliseAnswer,
});
