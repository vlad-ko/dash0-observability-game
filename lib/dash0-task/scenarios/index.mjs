// The scenario registry (#509 P9.0): task id -> scenario module. SERVER ONLY. A new task is one file here and one line below.
// A module declares: `grader` ('seeded' | 'readback'); `questions` (seeded: question id -> id); `link: {target, filtered}` (the Dash0
// view the link opens, and whether it carries the game.attempt.id filter); `build({seed, t0})` -> `{batches: [{signal, drafts}],
// answers}` (drafts, never stamped or encoded: lib/dash0-task/scenario.mjs does both, for every task); for a seeded task
// `grade(question, value, {batches, answers})` -> 'pass' | 'fail' | 'inconclusive' and `normalise(question, value)`, the canonical
// key of a wrong value; for a readback `readsBack`, the signals the player sends, which the probe looks in.
import connectTestSpan from './connect-test-span.mjs';
import itsUsFind from './its-us-find.mjs';

export const SCENARIOS = Object.freeze({
  'its-us-find': itsUsFind,
  'connect-test-span': connectTestSpan,
});
