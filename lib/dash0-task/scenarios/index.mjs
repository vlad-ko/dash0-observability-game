// The scenario registry (#509 P9.0): task id -> scenario module. SERVER ONLY. A new task is one file here and one line below.
// A module declares: `grader` ('seeded' | 'readback'); `questions` (seeded: the set of question ids, an object of id -> id like incident-lab QUESTION); `link: {target, filtered}` (the Dash0
// view the link opens, and whether it carries the game.attempt.id filter); `build({seed, t0})` -> `{batches: [{signal, drafts}],
// answers}` (drafts, never stamped or encoded: lib/dash0-task/scenario.mjs does both, for every task); a batch may also carry `resource`,
// a plain object of resource attributes (strings, numbers or booleans) that scenario.mjs merges OVER the game's default resource, so one
// attempt can send as several services (a batch is one resource); a batch may also carry `scope: {name, version?}`, the instrumentation scope of
// its records (a batch is one scope too), which scenario.mjs uses in place of the game's own, so one attempt can send spans from several
// instrumentations; no other key; it may not carry a `game.*` key, because only the stamp identifies a player; for a seeded task
// `grade(question, value, {batches, answers})` -> 'pass' | 'fail' | 'inconclusive' and `normalise(question, value)`, the canonical
// key of a wrong value; for a readback `readsBack`, the signals the player sends, which the probe looks in.
import avmScope from './avm-scope.mjs';
import connectTestSpan from './connect-test-span.mjs';
import itsUsFind from './its-us-find.mjs';
import { GRADER } from './kinds.mjs';
import semconvOldName from './semconv-old-name.mjs';
import whoDeployment from './who-deployment.mjs';

const GAME_PREFIX = 'game.';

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

/** What is wrong with the `resource` of a built batch (a list of plain sentences, empty when it is fine or absent). */
export function batchResourceProblems(resource) {
  if (resource === undefined) return [];
  if (resource === null || typeof resource !== 'object' || Array.isArray(resource)) return ['a batch resource must be a plain object'];
  const problems = [];
  for (const [key, value] of Object.entries(resource)) {
    if (key.startsWith(GAME_PREFIX)) problems.push(`a batch resource may not carry ${key}: only the stamp identifies a player`);
    if (!['string', 'number', 'boolean'].includes(typeof value)) problems.push(`the resource attribute ${key} must be a string, number or boolean`);
  }
  if (typeof resource['service.name'] === 'string' && resource['service.name'] === '') problems.push('service.name may not be empty');
  return problems;
}

/** What is wrong with the `scope` of a built batch (a list of plain sentences, empty when it is fine or absent). */
export function batchScopeProblems(scope) {
  if (scope === undefined) return [];
  if (scope === null || typeof scope !== 'object' || Array.isArray(scope)) return ['a batch scope must be a plain object'];
  const problems = [];
  if (typeof scope.name !== 'string' || scope.name === '') problems.push('a batch scope needs a non-empty name');
  if (scope.version !== undefined && typeof scope.version !== 'string') problems.push('a batch scope version must be a string');
  for (const key of Object.keys(scope)) if (key !== 'name' && key !== 'version') problems.push(`a batch scope may only carry name and version, not ${key}`);
  return problems;
}

export const SCENARIOS = Object.freeze({
  'its-us-find': itsUsFind,
  'connect-test-span': connectTestSpan,
  'who-deployment': whoDeployment,
  'avm-scope': avmScope,
  'semconv-old-name': semconvOldName,
});
