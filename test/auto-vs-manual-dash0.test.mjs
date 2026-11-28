// The Act 2 level "Auto vs manual" gains an In Dash0 step (#509 P9.2): task 'avm-scope', seeded, last. This pins the step's shape,
// that the finish text and a signed-out player are unchanged, and the server scenario's answer, decoys and grading.
// The sort and the two choices are test/act-2.test.mjs; the In Dash0 widget itself is test/dash0-task-step.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDom, q, click } from './helpers/dom.mjs';
import { createLevelContext } from '../lib/level-context.mjs';
import { runPlay, STEP_TYPES, validatePlay } from '../lib/play.mjs';
import { TASKS } from '../lib/dash0-task/tasks.mjs';
import { buildScenario } from '../lib/dash0-task/scenario.mjs';
import { SCENARIOS } from '../lib/dash0-task/scenarios/index.mjs';
import { CLIENT_SCOPES, MANUAL_SCOPE, SERVER_SCOPE } from '../lib/dash0-task/scenarios/avm-scope.mjs';
import CORE from '../content/core/levels/auto-vs-manual.mjs';
import level from '../levels/auto-vs-manual.mjs';

const steps = level.play.steps;
const dash0Step = steps.at(-1);
const S = { seed: 12345, t0: 1_800_000_000_000, tag: 'abcdefghij', attemptId: '0123456789abcdef' };
const SEEDS = [0, 1, 2, 7, 12345, 99999, 2 ** 31, 2 ** 32 - 1];
const settle = () => new Promise((resolve) => setImmediate(resolve));
const attr = (list, key) => list.find((a) => a.key === key)?.value?.stringValue;
const spansOf = (a) => a.batches.flatMap((b) => b.body.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans.map((sp) => ({ ...sp, scope: s.scope.name, resource: r.resource.attributes })))));
const CLIENT = 3; // OTLP SpanKind
const SERVER = 2;
/** The two CLIENT spans of the one outgoing call: the outer, and the inner that is its child. */
function pair(a) {
  const clients = spansOf(a).filter((s) => s.kind === CLIENT);
  const inner = clients.filter((c) => clients.some((o) => o.spanId === c.parentSpanId));
  assert.equal(inner.length, 1, 'exactly one CLIENT span is the child of another');
  return { inner: inner[0], outer: clients.find((o) => o.spanId === inner[0].parentSpanId), clients };
}

function fakeApi({ available, reason = null }) {
  const api = { skipped: [], available: () => available, reason: () => reason, skip: (ids, cause) => api.skipped.push([ids, cause]), passed() {}, downCause: () => null };
  return api;
}

function open(api) {
  const dom = makeDom();
  const results = [];
  const ctx = createLevelContext({
    level, ovBody: dom.body, ovActions: dom.actions, now: () => 0, shuffle: (a) => a, reduceMotion: true,
    onFinish: (id, r) => results.push(r), signal: new AbortController().signal, reportError: (e) => { throw e; },
  });
  if (api) ctx.dash0Task = api;
  runPlay(level, ctx, STEP_TYPES);
  return { ctx, results };
}

test('the In Dash0 step is last, after the sort and the two choices, and the play derives surfaces [game, dash0]', () => {
  const v = validatePlay(level.play);
  assert.deepEqual(v.errors, []);
  assert.deepEqual(v.surfaces, ['game', 'dash0']);
  assert.deepEqual(steps.map((s) => Object.keys(s).find((k) => ['sort', 'choice', 'dash0'].includes(k))), ['sort', 'choice', 'choice', 'dash0']);
});

test('the step is the seeded task avm-scope with the one question scope, a label and a hint, and names the attribute to find, not a sidebar tab', () => {
  const spec = dash0Step.dash0;
  assert.equal(spec.task, 'avm-scope');
  assert.equal(spec.grader, 'seeded');
  assert.deepEqual(spec.answers, ['scope']);
  assert.deepEqual(spec.answers, [...TASKS['avm-scope'].answers], 'the questions are the task registry\'s');
  assert.deepEqual(spec.fields.map((f) => f.key), spec.answers);
  assert.equal(spec.fields[0].hint, 'Give the scope name. Case does not matter.');
  for (const word of [/Open in Dash0/, /CLIENT/, /<code>otel\.scope\.name<\/code>/, /Span Sidebar/, /time range/, /inside|child|nested/i]) assert.match(dash0Step.intro, word, `the brief says: ${word}`);
  assert.doesNotMatch(dash0Step.intro, /\b(Scope|Resource|Overview|Attributes) tab\b/, 'no sidebar tab is named for the scope (where it shows is not documented)');
  assert.doesNotMatch(dash0Step.intro, /—/, 'no em dashes');
  assert.equal(SCENARIOS['avm-scope'].link.filtered, true);
  assert.equal(SCENARIOS['avm-scope'].link.target, 'traces');
});

test('the finish text never names the In Dash0 step or the task', () => {
  assert.doesNotMatch(level.play.finish, /\bin dash0\b/i);
  assert.ok(!level.play.finish.includes('avm-scope') && !level.play.finish.includes(dash0Step.dash0.id));
});

test('without the task the level plays exactly as before: the fix is the last step, Finish ends the level with the same text, and skip names avm-scope', async () => {
  const api = fakeApi({ available: false, reason: 'signed-out' });
  const { results } = open(api);
  assert.deepEqual(api.skipped, [[['avm-scope'], 'signed-out']]);
  assert.equal(q('#avm-find-start') === null, true, 'no Start for the task');
  assert.equal(results.length, 0);
  assert.equal(level.play.finish, CORE.play.finish);
});

test('the answer is a scope of the pool, the player\'s trace has one outgoing call twice and the answer is the inner span\'s scope, for every seed', () => {
  for (const seed of SEEDS) {
    const a = buildScenario('avm-scope', { ...S, seed });
    const { inner, outer } = pair(a);
    assert.equal(a.answers.scope, inner.scope, `seed ${seed}: the answer is the child's scope`);
    assert.ok(CLIENT_SCOPES.includes(a.answers.scope), 'from the pool');
    assert.notEqual(outer.scope, inner.scope);
    assert.equal(outer.name, inner.name, 'the same call, shown twice');
    assert.equal(outer.traceId, inner.traceId);
  }
});

test('the answer varies with the seed, and differs from every other scope sent in the same attempt', () => {
  const seen = new Set();
  for (let seed = 0; seed < 300; seed++) {
    const a = buildScenario('avm-scope', { ...S, seed });
    const scopes = spansOf(a).map((s) => s.scope);
    assert.equal(scopes.filter((s) => s === a.answers.scope).length, 1, `seed ${seed}: only the answer span carries it`);
    seen.add(a.answers.scope);
  }
  assert.ok(seen.size >= 8, `the seed moves the answer around the pool (saw ${seen.size})`);
  assert.ok(CLIENT_SCOPES.length >= 10);
});

test('no scope the player can be told or can guess: the pool is absent from the level text, and the fixed scopes are never the answer', () => {
  const text = JSON.stringify(CORE);
  for (const name of CLIENT_SCOPES) {
    assert.ok(!text.includes(name), `${name} is not in the level text`);
    const short = name.replace('@opentelemetry/instrumentation-', '');
    assert.ok(!new RegExp(`\\b${short}\\b`, 'i').test(text), `${short} is not in the level text`);
    assert.notEqual(name, SERVER_SCOPE.name);
    assert.notEqual(name, MANUAL_SCOPE.name);
  }
  assert.ok(!CLIENT_SCOPES.includes('@opentelemetry/instrumentation-undici') && !CLIENT_SCOPES.includes('@opentelemetry/instrumentation-http'), 'the two the level names are never an answer');
  for (const seed of SEEDS) assert.ok(![SERVER_SCOPE.name, MANUAL_SCOPE.name].includes(buildScenario('avm-scope', { ...S, seed }).answers.scope));
});

test('the trace is one back-end service with a manual scope, an automatic SERVER span and a single CLIENT span to the side', () => {
  const a = buildScenario('avm-scope', S);
  const spans = spansOf(a);
  assert.ok(spans.length >= 5 && spans.length <= 8);
  assert.equal(new Set(spans.map((s) => s.traceId)).size, 1);
  assert.equal(new Set(spans.map((s) => attr(s.resource, 'service.name'))).size, 1, 'one service');
  for (const s of spans) {
    assert.equal(attr(s.resource, 'telemetry.sdk.language'), 'nodejs');
    assert.notEqual(attr(s.resource, 'service.version'), '0.1.0');
  }
  assert.ok(spans.some((s) => s.scope === MANUAL_SCOPE.name && s.kind !== SERVER && s.kind !== CLIENT), 'manual spans');
  assert.ok(spans.some((s) => s.scope === SERVER_SCOPE.name && s.kind === SERVER), 'an automatic SERVER span');
  const { clients, outer } = pair(a);
  assert.equal(clients.length, 3, 'two for the duplicate, one other outgoing call');
  const other = clients.find((c) => c.name !== outer.name);
  assert.ok(other && CLIENT_SCOPES.includes(other.scope) && ![outer.scope].includes(other.scope));
  assert.deepEqual(buildScenario('avm-scope', S).batches, a.batches, 'deterministic');
  assert.equal(a.linkParams.attemptId, S.attemptId);
  assert.deepEqual(a.probeSignals, ['traces']);
});

test('grading: the scope passes in any case and padded, a decoy and another seed fail, empty is inconclusive, and the charge key is canonical', () => {
  const a = buildScenario('avm-scope', S);
  const { outer } = pair(a);
  assert.equal(a.grade('scope', a.answers.scope), 'pass');
  assert.equal(a.grade('scope', `  ${a.answers.scope.toUpperCase()} `), 'pass');
  for (const decoy of [outer.scope, SERVER_SCOPE.name, MANUAL_SCOPE.name]) assert.equal(a.grade('scope', decoy), 'fail', decoy);
  assert.equal(a.grade('scope', ''), 'inconclusive');
  assert.equal(a.grade('scope', '   '), 'inconclusive');
  assert.equal(a.grade('scope', 7), 'inconclusive');
  assert.equal(a.grade('other', 'x'), 'inconclusive');
  assert.equal(a.normalise('scope', '  @OpenTelemetry/X '), '@opentelemetry/x');
});
