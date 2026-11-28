// The scenario registry (#509 P9.0): task id -> scenario module. SERVER ONLY. A new task is one file here and one line below.
// A module declares: `grader` ('seeded' | 'readback'); `questions` (seeded: the set of question ids, an object of id -> id like incident-lab QUESTION); `link: {target, filtered}` (the Dash0
// view the link opens, and whether it carries the game.attempt.id filter); `build({seed, t0})` -> `{batches: [{signal, drafts}],
// answers}` (drafts, never stamped or encoded: lib/dash0-task/scenario.mjs does both, for every task); for a seeded task
// `grade(question, value, {batches, answers})` -> 'pass' | 'fail' | 'inconclusive' and `normalise(question, value)`, the canonical
// key of a wrong value; for a readback `readsBack`, the signals the player sends, which the probe looks in.
import connectTestSpan from './connect-test-span.mjs';
import itsUsFind from './its-us-find.mjs';
import { GRADER } from './kinds.mjs';

/** What is wrong with a scenario module's declaration: a list of plain sentences, empty when it is complete. */
export function scenarioProblems(module) {
  const problems = [];
  const fn = (name) => { if (typeof module?.[name] !== 'function') problems.push(`${name} must be a function`); };
  if (module?.grader !== GRADER.seeded && module?.grader !== GRADER.readback) problems.push('grader must be seeded or readback');
  if (typeof module?.link?.target !== 'string' || typeof module?.link?.filtered !== 'boolean') problems.push('link needs a target and filtered');
  fn('build');
  if (module?.grader === GRADER.seeded) {
    fn('grade');
    fn('normalise');
    if (module.questions === null || typeof module.questions !== 'object' || Object.keys(module.questions).length === 0) problems.push('a seeded scenario needs questions');
  }
  if (module?.grader === GRADER.readback && !(Array.isArray(module.readsBack) && module.readsBack.length > 0)) problems.push('a readback scenario needs readsBack');
  return problems;
}

export const SCENARIOS = Object.freeze({
  'its-us-find': itsUsFind,
  'connect-test-span': connectTestSpan,
});
