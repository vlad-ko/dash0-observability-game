// What the task server sends and what is right (#509 P5, P9.0). SERVER ONLY: this module and lib/dash0-task/scenarios/ hold the
// answer key, so no level, widget or browser module may import them (test/dash0-task-server-only.test.mjs). The seed that makes the
// key lives in Redis and never leaves the server.
//
// Every task is a module of lib/dash0-task/scenarios/ (index.mjs says what a module declares). This file is the one place that
// stamps and encodes: a module returns drafts, and every record leaves here carrying game.attempt.id, game.player.tag and
// game.task.id, and nothing else identifies a player.
import {
  encodeResourceLogs, encodeResourceMetrics, encodeResourceSpans, RESOURCE_ATTRIBUTES, SERVICE_NAME, SERVICE_VERSION,
} from '../otlp/encode.mjs';
import { batchResourceProblems, batchScopeProblems, SCENARIOS } from './scenarios/index.mjs';
import { GRADER, SIGNAL } from './scenarios/kinds.mjs';
import { stampFor } from './stamp.mjs';

export { GRADER };
export const TASKS = Object.freeze(Object.fromEntries(Object.entries(SCENARIOS).map(([id, s]) => [id, Object.freeze({ grader: s.grader })])));
export const SEED_LIMIT = 2 ** 32;
// The most records (spans, log records and metric points together) one attempt may send.
export const MAX_RECORDS_PER_ATTEMPT = 200;
// The deep link opens a window around the attempt: a little before its start, and long enough after it for slow ingest.
export const LINK_LEAD_MS = 5 * 60 * 1000;
export const LINK_WINDOW_MS = 60 * 60 * 1000;

/** The task's definition, or null for an unknown task. */
export const taskOf = (taskId) => (typeof taskId === 'string' && Object.hasOwn(TASKS, taskId) ? TASKS[taskId] : null);

const ENCODE = Object.freeze({
  [SIGNAL.traces]: encodeResourceSpans,
  [SIGNAL.logs]: encodeResourceLogs,
  [SIGNAL.metrics]: encodeResourceMetrics,
});
const countOf = (signal, drafts) => (signal === SIGNAL.metrics ? drafts.reduce((n, m) => n + (Array.isArray(m?.points) ? m.points.length : 0), 0) : drafts.length);

/**
 * The scenario `module` built for one attempt (the test seam of buildScenario); `taskId` goes in the stamp.
 * -> `{batches, answers, linkParams, probeSignals, grade?, normalise?}`: `batches` are `{signal, body}` ready for sendOtlp (none
 * for a readback); `answers` is the key or null; `probeSignals` the sorted signals the check must find data in before it grades;
 * `grade(q, v)` and `normalise(q, v)` (seeded only) answer for this attempt. Pure: the same inputs give the same output.
 * Throws on a bad input or a module that breaks a rule (an unknown signal, more than MAX_RECORDS_PER_ATTEMPT records).
 */
export function buildScenarioFrom(module, { taskId, seed, t0, tag, attemptId } = {}) {
  if (typeof t0 !== 'number' || !Number.isFinite(t0)) throw new TypeError('t0 must be a number');
  const stamp = stampFor({ tag, taskId, attemptId });
  const { link } = module;
  // `filtered` keeps game.attempt.id in the link. The boss link has none (the player finds their own trace: the step says so).
  const linkParams = { target: link.target, ...(link.filtered ? { attemptId } : {}), fromMs: t0 - LINK_LEAD_MS, toMs: t0 + LINK_WINDOW_MS };
  const built = module.build({ seed, t0 }); // a seeded module throws on a bad seed
  let total = 0;
  const batches = built.batches.map(({ signal, drafts, resource, scope }) => {
    if (!Object.hasOwn(ENCODE, signal)) throw new RangeError(`unknown signal: ${String(signal)}`);
    const bad = batchResourceProblems(resource);
    if (bad.length > 0) throw new TypeError(bad[0]);
    const badScope = batchScopeProblems(scope);
    if (badScope.length > 0) throw new TypeError(badScope[0]);
    total += countOf(signal, drafts);
    // A batch's own resource goes over the defaults, so a scenario can send as another service; the stamp is on the records, not here.
    // A batch's own scope replaces the game's whole (a scope is a name and a version together); without one the scope is the game's.
    return { signal, body: ENCODE[signal](drafts, { resource: { ...RESOURCE_ATTRIBUTES, ...resource }, scope: scope ?? { name: SERVICE_NAME, version: SERVICE_VERSION }, stamp }) };
  });
  if (total > MAX_RECORDS_PER_ATTEMPT) throw new RangeError('an attempt sends too many records');
  const probeSignals = [...new Set([...batches.map((b) => b.signal), ...(module.readsBack ?? [])])].sort();
  const out = { batches, answers: built.answers, linkParams, probeSignals };
  if (module.grade) {
    out.grade = (question, value) => module.grade(question, value, built);
    out.normalise = module.normalise;
  }
  return out;
}

/** `buildScenarioFrom` for the registered task `taskId`. Throws on an unknown task or a bad input. */
export function buildScenario(taskId, args = {}) {
  if (taskOf(taskId) === null) throw new RangeError('unknown task');
  return buildScenarioFrom(SCENARIOS[taskId], { ...args, taskId });
}
