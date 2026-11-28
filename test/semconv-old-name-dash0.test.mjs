// The Act 8 level "Semantic convention versions" gains an In Dash0 step (#509 P9.3): task 'semconv-old-name', seeded, last. This pins the
// step's shape, that a signed-out player plays the level as before, and the server scenario's one answer, decoys and grading.
// The spot and the choice are test/act-8.test.mjs; the In Dash0 widget itself is test/dash0-task-step.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeDom, q, click } from './helpers/dom.mjs';
import { createLevelContext } from '../lib/level-context.mjs';
import { runPlay, STEP_TYPES, validatePlay } from '../lib/play.mjs';
import { TASKS } from '../lib/dash0-task/tasks.mjs';
import { buildScenario } from '../lib/dash0-task/scenario.mjs';
import { SCENARIOS } from '../lib/dash0-task/scenarios/index.mjs';
import semconv, { canonical, SERVICES, STYLE } from '../lib/dash0-task/scenarios/semconv-old-name.mjs';
import level from '../levels/semantic-convention-versions.mjs';

const steps = level.play.steps;
const dash0Step = steps.at(-1);
const S = { seed: 12345, t0: 1_800_000_000_000, tag: 'abcdefghij', attemptId: '0123456789abcdef' };
const SEEDS = [0, 1, 2, 7, 12345, 99999, 2 ** 31, 2 ** 32 - 1];
const MANY = Array.from({ length: 300 }, (_, i) => i * 7919 + 3);
const TASK = 'semconv-old-name';
const attr = (list, key) => { const v = list.find((a) => a.key === key)?.value; return v === undefined ? undefined : (v.stringValue ?? v.intValue); };
const has = (list, key) => list.some((a) => a.key === key);
const resources = (batches) => batches.flatMap((b) => b.body.resourceSpans.map((r) => r.resource.attributes));
const spansOf = (batch) => batch.body.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans));
const settle = () => new Promise((resolve) => setImmediate(resolve));
/** What a service sends, read off its spans: 'old', 'dup', 'stable' (or 'mixed' if its spans disagree). */
function styleOf(batch) {
  const kinds = new Set(spansOf(batch).map((sp) => {
    const old = has(sp.attributes, 'http.method');
    const stable = has(sp.attributes, 'http.request.method');
    return old && stable ? 'dup' : old ? 'old' : stable ? 'stable' : 'none';
  }));
  return kinds.size === 1 ? [...kinds][0] : 'mixed';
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

test('the In Dash0 step is last, after the spot and the choice, and the play derives surfaces [game, dash0]', () => {
  const v = validatePlay(level.play);
  assert.deepEqual(v.errors, []);
  assert.deepEqual(v.surfaces, ['game', 'dash0']);
  assert.deepEqual(steps.map((s) => ['spot', 'choice', 'dash0'].find((k) => s[k])), ['spot', 'choice', 'dash0']);
});

test('the step is the seeded task semconv-old-name with the one question service, a label and exactly the answer-form hint', () => {
  const spec = dash0Step.dash0;
  assert.equal(spec.task, TASK);
  assert.equal(spec.grader, 'seeded');
  assert.deepEqual(spec.answers, ['service']);
  assert.deepEqual(spec.answers, [...TASKS[TASK].answers], 'the questions are the task registry\'s');
  assert.deepEqual(spec.fields.map((f) => f.key), spec.answers);
  assert.ok(spec.fields[0].label.endsWith('?'));
  assert.equal(spec.fields[0].hint, 'Give the service name. Case does not matter.');
  for (const word of [/Open in Dash0/, /http\.method/, /http\.request\.method/, /Trace Explorer/, /time range/, /group them by service/, /five back-end services/]) assert.match(dash0Step.intro, word, `the brief says: ${word}`);
  assert.equal(SCENARIOS[TASK].link.filtered, true);
  assert.equal(SCENARIOS[TASK].link.target, 'traces');
  assert.equal(TASKS[TASK].filterHint, undefined, 'the link filters on the attempt, so the step names no attribute to look for');
});

test('the brief names what to compare and never which service, nor a UI operator label, nor the dup/stable split', () => {
  const text = `${dash0Step.intro} ${dash0Step.dash0.fields[0].label} ${dash0Step.dash0.fields[0].hint}`;
  for (const name of SERVICES) assert.ok(!text.includes(name), `${name} is in the step`);
  assert.doesNotMatch(text, /is set|is not set|exists/i, 'no UI operator label is named as fact');
  assert.doesNotMatch(text, /http\/dup|OTEL_SEMCONV/, 'the opt-in values stay in the earlier steps');
});

test('the finish text never names the In Dash0 step or the task', () => {
  assert.doesNotMatch(level.play.finish, /\bin dash0\b/i);
  assert.ok(!level.play.finish.includes(TASK) && !level.play.finish.includes(dash0Step.dash0.id));
});

/** The reference path through the two game steps: the three old names, Check, Next, the right answer, Next or Finish. */
function solveGameSteps() {
  for (const id of ['http-target', 'net-host-port', 'http-status-code']) click(`[data-line="${id}"]`);
  click('#scv-spot-check');
  click('#scv-next');
  click('[data-pick="move-queries"]');
}

test('without the task the level plays exactly as before: the choice is the last step, Finish ends the level with the same text, and skip names the task', async () => {
  const api = fakeApi({ available: false, reason: 'signed-out' });
  const { results } = open(api);
  assert.deepEqual(api.skipped, [[[TASK], 'signed-out']]);
  solveGameSteps();
  assert.equal(q('#scv-find-start') === null, true, 'no Start for the task');
  assert.equal(q('#scv-next') === null, true, 'the choice has no Next to a third step');
  assert.equal(q('[data-finish]').disabled, false);
  click('[data-finish]');
  await settle();
  assert.equal(results.length, 1);
  assert.equal(results[0].text, level.play.finish);
});

test('with the task available the choice leads on, by Next and not Finish, to the Start of the task', () => {
  const api = fakeApi({ available: true });
  const { results } = open(api);
  solveGameSteps();
  assert.equal(q('[data-finish]') === null, true, 'the choice is not the last step now');
  assert.equal(q('#scv-next').disabled, false);
  click('#scv-next');
  assert.ok(q('#scv-find-start'), 'the task starts on the player\'s press');
  assert.deepEqual(api.skipped, []);
  assert.equal(results.length, 0);
});

test('the scenario story is the level\'s: stable services (http), dup services (http/dup) and one default service, in the level\'s own attribute pairs', () => {
  const a = buildScenario(TASK, S);
  assert.equal(a.batches.length, 5, 'one batch per service');
  const styles = a.batches.map(styleOf).sort();
  assert.deepEqual(styles, ['dup', 'dup', 'old', 'stable', 'stable']);
  for (const b of a.batches) {
    const style = styleOf(b);
    for (const sp of spansOf(b)) {
      const method = attr(sp.attributes, style === 'old' || style === 'dup' ? 'http.method' : 'http.request.method');
      assert.equal(sp.kind, 2, 'a server span');
      assert.equal(sp.name, `${method} ${attr(sp.attributes, 'http.route')}`, 'named {method} {route}');
      // Old names go with old names, stable with stable; http.route is "No change" and is in every era.
      assert.equal(has(sp.attributes, 'http.status_code'), style !== 'stable');
      assert.equal(has(sp.attributes, 'http.target'), style !== 'stable');
      assert.equal(has(sp.attributes, 'http.response.status_code'), style !== 'old');
      assert.equal(has(sp.attributes, 'url.path'), style !== 'old');
      assert.equal(attr(sp.attributes, 'http.method') ?? attr(sp.attributes, 'http.request.method'), method);
      assert.ok(has(sp.attributes, 'http.route'));
      if (style === 'dup') assert.equal(attr(sp.attributes, 'http.method'), attr(sp.attributes, 'http.request.method'), 'dup sends the same value under both names');
    }
  }
});

test('exactly one service in the attempt sends http.method without http.request.method, and it is the answer, for many seeds', () => {
  for (const seed of MANY) {
    const a = buildScenario(TASK, { ...S, seed });
    const old = a.batches.filter((b) => spansOf(b).some((sp) => has(sp.attributes, 'http.method') && !has(sp.attributes, 'http.request.method')));
    assert.equal(old.length, 1, `seed ${seed}`);
    assert.equal(styleOf(old[0]), 'old');
    assert.equal(attr(resources([old[0]])[0], 'service.name'), a.answers.service, `seed ${seed}`);
    assert.equal(a.batches.filter((b) => styleOf(b) === 'dup').length, 2);
  }
});

test('the answer is a pool name, differs from every decoy, decoys differ from each other, and the seed moves the answer and its place in the batches', () => {
  const seen = new Set();
  const places = new Set();
  for (const seed of MANY) {
    const a = buildScenario(TASK, { ...S, seed });
    const names = resources(a.batches).map((r) => attr(r, 'service.name'));
    assert.equal(new Set(names).size, 5, `seed ${seed}: five different names`);
    for (const n of names) assert.ok(SERVICES.includes(n), `seed ${seed}: ${n} is from the pool`);
    assert.equal(names.filter((n) => n === a.answers.service).length, 1);
    seen.add(a.answers.service);
    places.add(names.indexOf(a.answers.service));
  }
  assert.ok(seen.size >= 8, `the answer moves around the pool (${seen.size})`);
  assert.deepEqual([...places].sort(), [0, 1, 2, 3, 4], 'the answer is in every place');
});

test('no pool name appears anywhere under content/, and none hints at being old', () => {
  const files = [];
  const walk = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
  walk(new URL('../content', import.meta.url).pathname);
  assert.ok(files.length > 20, 'content was read');
  const all = files.map((f) => readFileSync(f, 'utf8').toLowerCase()).join('\n');
  for (const name of SERVICES) {
    assert.ok(!all.includes(name), `${name} appears in content/`);
    assert.doesNotMatch(name, /legacy|old|v\d|deprecated|classic|stable|dup|new|next|prev/, `${name} hints at its age`);
  }
  assert.equal(new Set(SERVICES).size, SERVICES.length);
  assert.ok(SERVICES.length >= 10, 'a pool large enough that a guess is not a coin toss');
});

test('every service is a back end of its own: a service.version, an SDK, never the game\'s browser defaults, and the SDK language varies with the seed', () => {
  const rs = resources(buildScenario(TASK, S).batches);
  for (const r of rs) {
    assert.notEqual(attr(r, 'telemetry.sdk.name'), 'oncall-game-otlp');
    assert.ok(['nodejs', 'java', 'python', 'go', 'dotnet'].includes(attr(r, 'telemetry.sdk.language')));
    assert.match(attr(r, 'service.version'), /^\d+\.\d+\.\d+$/);
    assert.notEqual(attr(r, 'service.version'), '0.1.0');
  }
  const langs = new Set(SEEDS.flatMap((seed) => resources(buildScenario(TASK, { ...S, seed }).batches).map((r) => attr(r, 'telemetry.sdk.language'))));
  assert.ok(langs.size >= 3, 'the SDK language varies');
});

test('grading: trimmed and case-insensitive passes; a decoy fails; empty and non-names are inconclusive; normalise uses the same reading', () => {
  const a = buildScenario(TASK, S);
  const right = a.answers.service;
  const decoy = SERVICES.find((n) => n !== right);
  assert.equal(a.grade('service', right), 'pass');
  assert.equal(a.grade('service', `  ${right.toUpperCase()}\n`), 'pass');
  assert.equal(a.grade('service', decoy), 'fail');
  assert.equal(a.grade('service', 'not-a-service-in-the-pool'), 'fail');
  for (const v of ['', '   ', `the service is ${right}`, `${right} ${decoy}`, 'x'.repeat(101), 42, null, undefined, {}]) assert.equal(a.grade('service', v), 'inconclusive', JSON.stringify(v));
  assert.equal(a.grade('other', right), 'inconclusive', 'an unknown question');
  assert.equal(a.normalise('service', `  ${right.toUpperCase()} `), right);
  assert.equal(a.normalise('service', 'two words'), '', 'what grade will not read, normalise does not key');
  assert.equal(canonical(' A-b '), 'a-b');
  assert.equal(semconv.normalise('service', 'X'), 'x');
});

test('building twice gives the same answers, grades and batches (a batch sent twice cannot change the answer)', () => {
  for (const seed of SEEDS) {
    const a = buildScenario(TASK, { ...S, seed });
    const b = buildScenario(TASK, { ...S, seed });
    assert.deepEqual(b.answers, a.answers);
    assert.deepEqual(b.batches, a.batches);
    assert.equal(b.grade('service', a.answers.service), 'pass');
  }
});

test('the spans are small, in five traces of two, carry the attempt stamp, and the link keeps the attempt filter and asks for traces only', () => {
  const a = buildScenario(TASK, S);
  const all = a.batches.flatMap(spansOf);
  assert.equal(all.length, 10);
  for (const b of a.batches) assert.equal(new Set(spansOf(b).map((sp) => sp.traceId)).size, 1, 'a service\'s two spans share a trace');
  assert.equal(new Set(all.map((sp) => sp.traceId)).size, 5);
  for (const sp of all) assert.equal(attr(sp.attributes, 'game.attempt.id'), S.attemptId);
  assert.equal(a.linkParams.attemptId, S.attemptId);
  assert.deepEqual(a.probeSignals, ['traces']);
});

test('a bad seed is refused with the exact message, never built', () => {
  for (const seed of [-1, 1.5, 2 ** 32, NaN, '7', undefined]) {
    assert.throws(() => semconv.build({ seed, t0: S.t0 }), { name: 'TypeError', message: 'seed must be an integer in 0..2^32-1' }, String(seed));
  }
  assert.equal(STYLE.old, 'old');
});
