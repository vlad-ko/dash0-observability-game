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
import { MANUAL_SCOPE, SERVER_SCOPE_NAME, SERVER_SCOPE_VERSION, SIDE_SCOPE_NAME, SIDE_SCOPE_VERSION, TWIN_SCOPE_NAME, VERSIONS } from '../lib/dash0-task/scenarios/avm-scope.mjs';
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
/** The two GET CLIENT spans of the one fetch, and all the CLIENT spans. */
function pair(a) {
  const clients = spansOf(a).filter((s) => s.kind === CLIENT);
  const twins = clients.filter((c) => c.name === 'GET');
  assert.equal(twins.length, 2, 'exactly two GET CLIENT spans');
  return { twins, clients };
}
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

test('the step is the seeded task avm-scope with the one question versions, a label and a hint, and it names the attributes, not a sidebar tab, the cause or the values', () => {
  const spec = dash0Step.dash0;
  assert.equal(spec.task, 'avm-scope');
  assert.equal(spec.grader, 'seeded');
  assert.deepEqual(spec.answers, ['versions']);
  assert.deepEqual(spec.answers, [...TASKS['avm-scope'].answers], 'the questions are the task registry\'s');
  assert.deepEqual(spec.fields.map((f) => f.key), spec.answers);
  assert.match(spec.fields[0].label, /scope versions of the two GET spans for that fetch/);
  assert.match(spec.fields[0].hint, /two versions, separated by a comma/);
  assert.match(spec.fields[0].hint, /order does not matter/);
  for (const word of [/Open in Dash0/, /fetch to the inventory service/, /two CLIENT spans named GET/, /<code>otel\.scope\.name<\/code>/, /<code>otel\.scope\.version<\/code>/, /Span Sidebar/, /Source tab/, /time range/, /library or module/, /same library, so compare their scope versions/, /one more CLIENT span/]) assert.match(dash0Step.intro, word, `the brief says: ${word}`);
  assert.doesNotMatch(dash0Step.intro, /\b(Scope|Resource|Overview|Attributes) tab\b/, 'no other sidebar tab is named for the scope');
  assert.doesNotMatch(dash0Step.intro, /because|registered|twice|two setups|nested/i, 'the brief gives neither the cause nor the shape');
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

test('the twins are one instrumentation registered twice: same scope name, kind and call name, siblings under the SERVER span with the same start and end, and the answer is their two versions', () => {
  for (const seed of SEEDS) {
    const a = buildScenario('avm-scope', { ...S, seed });
    const { twins } = pair(a);
    const server = spansOf(a).find((s) => s.kind === SERVER);
    for (const t of twins) {
      assert.equal(t.scope, TWIN_SCOPE_NAME, 'both come from the one instrumentation');
      assert.equal(t.parentSpanId, server.spanId, 'a sibling under the SERVER span, not nested');
    }
    assert.equal(twins[0].startTimeUnixNano, twins[1].startTimeUnixNano, 'they start together');
    assert.equal(twins[0].endTimeUnixNano, twins[1].endTimeUnixNano, 'and end together');
    assert.notEqual(twins[0].spanId, twins[1].spanId);
    assert.deepEqual(a.answers, { versions: [twins[0].scopeVersion, twins[1].scopeVersion].sort().join(',') }, `seed ${seed}: the answer is the pair`);
    assert.ok(twins.every((t) => VERSIONS.includes(t.scopeVersion)), 'published undici versions');
  }
});

test('every scope version in the trace is different, and the answer varies with the seed', () => {
  const pairs = new Set();
  for (let seed = 0; seed < 300; seed++) {
    const a = buildScenario('avm-scope', { ...S, seed });
    const vs = spansOf(a).filter((s) => s.scope !== MANUAL_SCOPE.name).map((s) => s.scopeVersion);
    assert.equal(vs.length, 4);
    assert.equal(new Set(vs).size, 4, `seed ${seed}: the instrumentation versions are all different`);
    assert.ok(!vs.includes(MANUAL_SCOPE.version));
    pairs.add(a.answers.versions);
  }
  assert.ok(pairs.size >= 100, `the seed moves the answer around the pairs (saw ${pairs.size})`);
  assert.equal(new Set(VERSIONS).size, VERSIONS.length);
  assert.ok(![SERVER_SCOPE_VERSION, SIDE_SCOPE_VERSION].some((v) => VERSIONS.includes(v)), 'the other scopes\' versions are never a twin\'s');
});

test('no version the task can send appears anywhere under content/, so none can be read off the level\'s words', () => {
  const text = filesUnder(new URL('../content', import.meta.url).pathname).map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const v of VERSIONS) assert.ok(!new RegExp(`(?<![\\d.])${v.replaceAll('.', '\\.')}(?![\\d.]*\\d)`).test(text), `${v} is in content/`);
  assert.ok(VERSIONS.length >= 30);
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
  assert.equal(side[0].name, 'pg.query:SELECT carts', 'named the way the package names it');
  assert.equal(side[0].parentSpanId, spans.find((s) => s.kind === SERVER).spanId, 'a child of the SERVER span');
  assert.deepEqual(buildScenario('avm-scope', S).batches, a.batches, 'deterministic');
  assert.equal(a.linkParams.attemptId, S.attemptId);
  assert.deepEqual(a.probeSignals, ['traces']);
});

test('grading: the two versions in either order pass, in any case, padded, with a leading v, and however they are separated or wrapped (a word besides the two versions does not matter)', () => {
  const a = buildScenario('avm-scope', S);
  const [x, y] = a.answers.versions.split(',');
  for (const v of [`${x},${y}`, `${y},${x}`, `${y} ${x}`, ` V${x} and v${y} `, `${x.toUpperCase()}, ${y}`, `${x}\n${y}`, `${x}, ${y}.`, `(${x}, ${y})`, `${x}; ${y}`, `${x} & ${y}`, `${x}/${y}`, `${x} or ${y}`, `undici ${x} ${y}`]) assert.equal(a.grade('versions', v), 'pass', v);
});

test('grading: a swapped-in decoy, the other scopes\' versions and another seed\'s pair fail', () => {
  const a = buildScenario('avm-scope', S);
  const [x, y] = a.answers.versions.split(',');
  const spans = spansOf(a);
  const server = spans.find((s) => s.kind === SERVER).scopeVersion;
  const side = spans.find((s) => s.scope === SIDE_SCOPE_NAME).scopeVersion;
  for (const wrong of [`${x},${server}`, `${y},${side}`, `${server},${side}`, `${x},${MANUAL_SCOPE.version}`, `${x},${x === '0.10.0' ? '0.10.1' : '0.10.0'}`]) assert.equal(a.grade('versions', wrong), 'fail', wrong);
  let other;
  for (let seed = S.seed + 1; other === undefined; seed++) {
    const b = buildScenario('avm-scope', { ...S, seed });
    if (b.answers.versions !== a.answers.versions) other = b.answers.versions;
  }
  assert.equal(a.grade('versions', other), 'fail', 'another seed\'s answer');
});

test('grading: empty, one version, three versions, a repeat or an unreadable value is inconclusive, never a fail', () => {
  const a = buildScenario('avm-scope', S);
  const [x, y] = a.answers.versions.split(',');
  for (const v of ['', '   ', x, `${x},${x}`, `${x},${y},0.12.0`, `${x},${x},${y}`, `${x} and`, 'none', 'not sure', `undici ${x}`, `${x} foo`, `file.${x} ${y}`, `${x.split('.').slice(0, 2).join('.')} ${y.split('.').slice(0, 2).join('.')}`, `${x}.1 ${y}`, 7, null, undefined]) assert.equal(a.grade('versions', v), 'inconclusive', String(v));
  assert.equal(a.grade('scope', `${x},${y}`), 'inconclusive', 'an unknown question');
});

test('the charge key is the sorted pair, so the same wrong pair in either order is one key', () => {
  const a = buildScenario('avm-scope', S);
  assert.equal(a.normalise('versions', ' V0.30.0 and 0.12.0'), '0.12.0,0.30.0');
  assert.equal(a.normalise('versions', '0.12.0, 0.30.0'), a.normalise('versions', '0.30.0 0.12.0'));
  assert.notEqual(a.normalise('versions', '0.12.0,0.30.0'), a.normalise('versions', '0.12.0,0.31.0'));
});
