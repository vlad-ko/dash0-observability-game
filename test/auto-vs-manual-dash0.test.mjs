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
import { MANUAL_SCOPE, SERVER_SCOPE_NAME, SIDE_SCOPE_NAME, TWIN_SCOPE_NAME, VERSIONS } from '../lib/dash0-task/scenarios/avm-scope.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import CORE from '../content/core/levels/auto-vs-manual.mjs';
import level from '../levels/auto-vs-manual.mjs';

const steps = level.play.steps;
const dash0Step = steps.at(-1);
const S = { seed: 12345, t0: 1_800_000_000_000, tag: 'abcdefghij', attemptId: '0123456789abcdef' };
const SEEDS = [0, 1, 2, 7, 12345, 99999, 2 ** 31, 2 ** 32 - 1];
const settle = () => new Promise((resolve) => setImmediate(resolve));
const attr = (list, key) => list.find((a) => a.key === key)?.value?.stringValue;
const spansOf = (a) => a.batches.flatMap((b) => b.body.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans.map((sp) => ({ ...sp, scope: s.scope.name, scopeVersion: s.scope.version, resource: r.resource.attributes })))));
const CLIENT = 3; // OTLP SpanKind
const SERVER = 2;
/** The two CLIENT spans of the one outgoing call: the outer, and the inner that is its child. */
function pair(a) {
  const clients = spansOf(a).filter((s) => s.kind === CLIENT);
  const inner = clients.filter((c) => clients.some((o) => o.spanId === c.parentSpanId));
  assert.equal(inner.length, 1, 'exactly one CLIENT span is the child of another');
  return { inner: inner[0], outer: clients.find((o) => o.spanId === inner[0].parentSpanId), clients };
}
const versions = (a) => spansOf(a).map((s) => s.scopeVersion);
const filesUnder = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? filesUnder(join(dir, f)) : [join(dir, f)]));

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

test('the step is the seeded task avm-scope with the questions outerVersion and innerVersion, each with a label and a hint, and it names the attributes, not a sidebar tab, the cause or the span to pick', () => {
  const spec = dash0Step.dash0;
  assert.equal(spec.task, 'avm-scope');
  assert.equal(spec.grader, 'seeded');
  assert.deepEqual(spec.answers, ['outerVersion', 'innerVersion']);
  assert.deepEqual(spec.answers, [...TASKS['avm-scope'].answers], 'the questions are the task registry\'s');
  assert.deepEqual(spec.fields.map((f) => f.key), spec.answers);
  assert.match(spec.fields[0].label, /outer \(parent\)/);
  assert.match(spec.fields[1].label, /inner \(child\)/);
  for (const f of spec.fields) assert.equal(f.hint, 'Give each version as Dash0 shows it.');
  for (const word of [/Open in Dash0/, /CLIENT/, /<code>otel\.scope\.name<\/code>/, /<code>otel\.scope\.version<\/code>/, /Span Sidebar/, /time range/, /library or module/]) assert.match(dash0Step.intro, word, `the brief says: ${word}`);
  assert.doesNotMatch(dash0Step.intro, /\b(Scope|Resource|Overview|Attributes|Source) tab\b/, 'no sidebar tab is named for the scope (where it shows is not confirmed)');
  assert.doesNotMatch(dash0Step.intro, /because|registered|twice|same instrumentation|inner one|child of/i, 'the brief gives neither the cause nor the span to pick');
  assert.doesNotMatch(dash0Step.intro, /—/, 'no em dashes');
  assert.equal(SCENARIOS['avm-scope'].link.filtered, true);
  assert.equal(SCENARIOS['avm-scope'].link.target, 'traces');
});

test('the finish text never names the In Dash0 step or the task', () => {
  assert.doesNotMatch(level.play.finish, /\bin dash0\b/i);
  assert.ok(!level.play.finish.includes('avm-scope') && !level.play.finish.includes(dash0Step.dash0.id));
});

/** The reference path through the three game steps: the sort, the right why, the right fix. */
function solveGameSteps() {
  for (const [item, bucket] of AVM_SORT) {
    click(`[data-item="${item}"]`);
    click(`[data-bucket="${bucket}"]`);
  }
  click('#avm-next');
  click('[data-pick="two-setups"]');
  click('#avm-next');
  click('[data-pick="keep-one"]');
}
const AVM_SORT = [['server', 'auto'], ['loyalty', 'manual'], ['redis', 'auto'], ['coupon', 'manual'], ['client', 'auto'], ['item-count', 'manual']];

test('without the task the level plays exactly as before: the fix is the last step, Finish ends the level with the same text, and skip names avm-scope', async () => {
  const api = fakeApi({ available: false, reason: 'signed-out' });
  const { results } = open(api);
  assert.deepEqual(api.skipped, [[['avm-scope'], 'signed-out']]);
  solveGameSteps();
  assert.equal(q('#avm-find-start') === null, true, 'no Start for the task');
  assert.equal(q('#avm-next') === null, true, 'the fix has no Next to a fourth step');
  assert.equal(q('[data-finish]').disabled, false);
  click('[data-finish]');
  await settle();
  assert.equal(results.length, 1);
  assert.equal(results[0].text, CORE.play.finish);
  assert.equal(level.play.finish, CORE.play.finish);
});

test('with the task available the fix leads on, by Next and not Finish, to the Start of the task', () => {
  const api = fakeApi({ available: true });
  const { results } = open(api);
  solveGameSteps();
  assert.equal(q('[data-finish]') === null, true, 'the fix is not the last step now');
  assert.equal(q('#avm-next').disabled, false);
  click('#avm-next');
  assert.ok(q('#avm-find-start'), 'the task starts on the player\'s press');
  assert.deepEqual(api.skipped, []);
  assert.equal(results.length, 0);
});

test('the twins are one instrumentation registered twice: same scope name and kind, the same call name, the inner nested in the outer, the answers their scope versions', () => {
  for (const seed of SEEDS) {
    const a = buildScenario('avm-scope', { ...S, seed });
    const { inner, outer } = pair(a);
    assert.equal(outer.scope, TWIN_SCOPE_NAME);
    assert.equal(inner.scope, TWIN_SCOPE_NAME, 'both come from the one instrumentation');
    assert.equal(outer.name, 'GET', 'the HTTP client span name: the method');
    assert.equal(inner.name, 'GET');
    assert.equal(outer.traceId, inner.traceId);
    assert.equal(a.answers.outerVersion, outer.scopeVersion, `seed ${seed}: the outer answer is the outer span's version`);
    assert.equal(a.answers.innerVersion, inner.scopeVersion, `seed ${seed}: the inner answer is the inner span's version`);
    assert.ok(VERSIONS.includes(a.answers.outerVersion) && VERSIONS.includes(a.answers.innerVersion));
  }
});

test('every scope version in the trace is different, the answers vary with the seed, and none is the service\'s own version', () => {
  const outers = new Set();
  const inners = new Set();
  for (let seed = 0; seed < 300; seed++) {
    const a = buildScenario('avm-scope', { ...S, seed });
    const all = versions(a);
    const clientVersions = spansOf(a).filter((s) => s.scope !== MANUAL_SCOPE.name).map((s) => s.scopeVersion);
    assert.equal(new Set(clientVersions).size, clientVersions.length, `seed ${seed}: the instrumentation versions are all different`);
    assert.ok(!clientVersions.includes(MANUAL_SCOPE.version));
    assert.notEqual(a.answers.outerVersion, a.answers.innerVersion);
    assert.ok(all.every((v) => typeof v === 'string' && v !== ''));
    outers.add(a.answers.outerVersion);
    inners.add(a.answers.innerVersion);
  }
  assert.ok(outers.size >= 40 && inners.size >= 40, `the seed moves each answer around the range (saw ${outers.size} and ${inners.size})`);
});

test('no version the task can send appears anywhere under content/, so none can be read off the level\'s words', () => {
  const text = filesUnder(new URL('../content', import.meta.url).pathname).map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const v of VERSIONS) assert.ok(!new RegExp(`(?<![\\d.])${v.replaceAll('.', '\\.')}(?![\\d.]*\\d)`).test(text), `${v} is in content/`);
  assert.ok(VERSIONS.length >= 100);
});

test('the trace is one back-end service with a manual scope, an automatic SERVER span and a single CLIENT span from another instrumentation to the side', () => {
  const a = buildScenario('avm-scope', S);
  const spans = spansOf(a);
  assert.equal(spans.length, 6);
  assert.equal(new Set(spans.map((s) => s.traceId)).size, 1);
  assert.equal(new Set(spans.map((s) => attr(s.resource, 'service.name'))).size, 1, 'one service');
  for (const s of spans) {
    assert.equal(attr(s.resource, 'telemetry.sdk.language'), 'nodejs');
    assert.notEqual(attr(s.resource, 'service.version'), '0.1.0');
  }
  assert.ok(spans.some((s) => s.scope === MANUAL_SCOPE.name && s.kind !== SERVER && s.kind !== CLIENT), 'manual spans');
  assert.ok(spans.some((s) => s.scope === SERVER_SCOPE_NAME && s.kind === SERVER), 'an automatic SERVER span');
  const { clients } = pair(a);
  assert.equal(clients.length, 3, 'two for the duplicate, one other outgoing call');
  const side = clients.filter((c) => c.scope === SIDE_SCOPE_NAME);
  assert.equal(side.length, 1);
  assert.notEqual(side[0].scope, TWIN_SCOPE_NAME);
  assert.deepEqual(buildScenario('avm-scope', S).batches, a.batches, 'deterministic');
  assert.equal(a.linkParams.attemptId, S.attemptId);
  assert.deepEqual(a.probeSignals, ['traces']);
});

test('grading: each version passes in any case, padded or with a leading v; the side call, the SERVER, the swapped twin and another seed fail; empty is inconclusive; the charge key is canonical', () => {
  const a = buildScenario('avm-scope', S);
  const { inner, outer, clients } = pair(a);
  const server = spansOf(a).find((s) => s.kind === SERVER);
  const side = clients.find((c) => c.scope === SIDE_SCOPE_NAME);
  const other = buildScenario('avm-scope', { ...S, seed: S.seed + 1 });
  for (const q2 of ['outerVersion', 'innerVersion']) {
    const own = a.answers[q2];
    assert.equal(a.grade(q2, own), 'pass');
    assert.equal(a.grade(q2, `  v${own} `), 'pass');
    assert.equal(a.grade(q2, `V${own}`), 'pass');
    for (const wrong of [side.scopeVersion, server.scopeVersion, MANUAL_SCOPE.version, other.answers[q2], other.answers.outerVersion]) assert.equal(a.grade(q2, wrong), 'fail', `${q2} ${wrong}`);
    assert.equal(a.grade(q2, ''), 'inconclusive');
    assert.equal(a.grade(q2, '   '), 'inconclusive');
    assert.equal(a.grade(q2, 7), 'inconclusive');
  }
  assert.equal(a.grade('innerVersion', outer.scopeVersion), 'fail', 'the swapped twin');
  assert.equal(a.grade('outerVersion', inner.scopeVersion), 'fail', 'the swapped twin');
  assert.equal(a.grade('scope', 'x'), 'inconclusive', 'an unknown question');
  assert.equal(a.normalise('innerVersion', '  V0.44.1 '), '0.44.1');
  assert.equal(a.normalise('innerVersion', '0.44.1'), '0.44.1');
});
