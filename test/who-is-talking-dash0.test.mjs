// The Act 1 boss "Who is talking?" gains an In Dash0 step (#509 P9.1): task 'who-deployment', seeded, last. This pins the step's
// shape, that the finish text and a signed-out player are unchanged, and the server scenario's decoys, resend rule and grading.
// The incident and the closing choice are test/who-is-talking.test.mjs; the In Dash0 widget itself is test/dash0-task-step.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDom, q, click } from './helpers/dom.mjs';
import { createLevelContext } from '../lib/level-context.mjs';
import { runPlay, STEP_TYPES, validatePlay } from '../lib/play.mjs';
import { TASKS } from '../lib/dash0-task/tasks.mjs';
import { buildScenario } from '../lib/dash0-task/scenario.mjs';
import { SCENARIOS } from '../lib/dash0-task/scenarios/index.mjs';
import { DEPLOYMENTS, FALLBACK_SERVICE } from '../lib/dash0-task/scenarios/who-deployment.mjs';
import level from '../levels/who-is-talking.mjs';

const steps = level.play.steps;
const dash0Step = steps.at(-1);
const S = { seed: 12345, t0: 1_800_000_000_000, tag: 'abcdefghij', attemptId: '0123456789abcdef' };
const SEEDS = [0, 1, 2, 7, 12345, 99999, 2 ** 31, 2 ** 32 - 1];
const attr = (list, key) => list.find((a) => a.key === key)?.value?.stringValue;
const resources = (batches) => batches.flatMap((b) => b.body.resourceSpans.map((r) => r.resource.attributes));
const settle = () => new Promise((resolve) => setImmediate(resolve));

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

test('the In Dash0 step is last, after the incident and the choice, and the play derives surfaces [game, dash0] and mechanics [incident, choice]', () => {
  const v = validatePlay(level.play);
  assert.deepEqual(v.errors, []);
  assert.deepEqual(v.surfaces, ['game', 'dash0']);
  assert.deepEqual(steps.map((s) => Object.keys(s).find((k) => ['incident', 'choice', 'dash0'].includes(k))), ['incident', 'choice', 'dash0']);
});

test('the step is the seeded task who-deployment with the one question deployment, a label and a hint', () => {
  const spec = dash0Step.dash0;
  assert.equal(spec.task, 'who-deployment');
  assert.equal(spec.grader, 'seeded');
  assert.deepEqual(spec.answers, ['deployment']);
  assert.deepEqual(spec.answers, [...TASKS['who-deployment'].answers], 'the questions are the task registry\'s');
  assert.deepEqual(spec.fields.map((f) => f.key), spec.answers);
  assert.ok(spec.fields[0].label.endsWith('?') && spec.fields[0].hint.length > 10);
  assert.doesNotMatch(spec.fields[0].hint, /pod|service/i, 'the hint names no trap');
  assert.doesNotMatch(dash0Step.intro, /among the span's resource attributes|owns the pod is/, 'the brief does not give the lesson away');
  for (const word of [/Open in Dash0/, /unknown_service:node/, /Span Sidebar/, /Resource tab/, /time range/]) assert.match(dash0Step.intro, word, `the brief says: ${word}`);
  assert.equal(TASKS['who-deployment'].filterHint, undefined, 'the link filters on the attempt, so the step names no attribute to look for');
  assert.equal(SCENARIOS['who-deployment'].link.filtered, true);
});

test('the finish text never names the In Dash0 step or the task', () => {
  assert.doesNotMatch(level.play.finish, /\bin dash0\b/i);
  assert.ok(!level.play.finish.includes('who-deployment') && !level.play.finish.includes(dash0Step.dash0.id));
});

/** The reference path through the two game steps: two clues, the right hypothesis, Next, the right fix. */
function solveGameSteps() {
  click('[data-view="alert-resource"]');
  click('[data-view="deploy-history"]');
  click('[data-hypothesis="name-dropped"]');
  click('#wit-next');
  click('[data-pick="env-var"]');
}

test('without the task the level plays exactly as before: the fix is the last step, Finish ends the level with the same text, and skip names who-deployment', async () => {
  const api = fakeApi({ available: false, reason: 'signed-out' });
  const { results } = open(api);
  assert.deepEqual(api.skipped, [[['who-deployment'], 'signed-out']]);
  solveGameSteps();
  assert.equal(q('#wit-find-start') === null, true, 'no Start for the task');
  assert.equal(q('#wit-next') === null, true, 'the fix has no Next to a third step');
  assert.equal(q('[data-finish]').disabled, false);
  click('[data-finish]');
  await settle();
  assert.equal(results.length, 1);
  assert.equal(results[0].text, level.play.finish);
});

test('with the task available the fix leads on, by Next and not Finish, to the Start of the task', () => {
  const api = fakeApi({ available: true });
  const { results } = open(api);
  solveGameSteps();
  assert.equal(q('[data-finish]') === null, true, 'the fix is not the last step now');
  assert.equal(q('#wit-next').disabled, false);
  click('#wit-next');
  assert.ok(q('#wit-find-start'), 'the task starts on the player\'s press');
  assert.deepEqual(api.skipped, []);
  assert.equal(results.length, 0);
});

test('who-deployment: the answer is a pool name, the trace is three services, and the player\'s has the fallback name and the answer', () => {
  for (const seed of SEEDS) {
    const a = buildScenario('who-deployment', { ...S, seed });
    const rs = resources(a.batches);
    assert.equal(rs.length, 3, 'three services');
    assert.ok(DEPLOYMENTS.includes(a.answers.deployment), `seed ${seed}: from the pool`);
    const mine = rs.filter((r) => attr(r, 'service.name') === FALLBACK_SERVICE);
    assert.equal(mine.length, 1, 'one service sends the fallback name');
    assert.equal(attr(mine[0], 'k8s.deployment.name'), a.answers.deployment);
    assert.ok(attr(mine[0], 'k8s.pod.name').startsWith(`${a.answers.deployment}-`));
    assert.ok(attr(mine[0], 'k8s.namespace.name'));
    assert.equal(attr(mine[0], 'telemetry.sdk.language'), 'nodejs', 'the scenario resource wins over the game default');
  }
});

test('I-decoy: every other service names a deployment that is not the answer, and the names differ from each other, for every seed', () => {
  const seen = new Set();
  for (let seed = 0; seed < 200; seed++) {
    const a = buildScenario('who-deployment', { ...S, seed });
    const others = resources(a.batches).filter((r) => attr(r, 'service.name') !== FALLBACK_SERVICE).map((r) => attr(r, 'k8s.deployment.name'));
    assert.equal(others.length, 2);
    for (const d of others) { assert.ok(DEPLOYMENTS.includes(d)); assert.notEqual(d, a.answers.deployment, `seed ${seed}`); }
    assert.notEqual(others[0], others[1], `seed ${seed}: the decoys differ`);
    seen.add(a.answers.deployment);
  }
  assert.ok(seen.size >= 5, 'the seed moves the answer around the pool');
});

test('the pool never holds the deployment the player named in the incident, and no span or service name points at a pool entry', () => {
  const view = steps[0].incident.views.find((v) => v.id === 'alert-resource').html;
  const named = view.match(/<code>k8s\.deployment\.name<\/code><\/td><td><code>([a-z0-9-]+)<\/code>/)?.[1];
  assert.ok(named, 'the incident view names the deployment');
  assert.ok(!DEPLOYMENTS.includes(named), `${named} is not in the pool`);
  assert.match(level.play.finish, new RegExp(named), 'the finish text names it too');
  const a = buildScenario('who-deployment', S);
  const words = a.batches.flatMap((b) => [...resources([b]).map((r) => attr(r, 'service.name')), ...b.body.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((x) => x.spans.map((sp) => sp.name)))]);
  for (const d of DEPLOYMENTS) for (const w of words) assert.ok(!w.includes(d.split('-')[0]), `${w} suggests ${d}`);
  assert.ok(!words.some((w) => w.includes(named.slice(0, 5))), 'nor the incident deployment');
});

test('the decoys are back ends of their own: a node SDK and a service.version each, never the game\'s browser defaults', () => {
  const rs = resources(buildScenario('who-deployment', S).batches);
  for (const r of rs) {
    assert.equal(attr(r, 'telemetry.sdk.language'), 'nodejs');
    assert.notEqual(attr(r, 'telemetry.sdk.name'), 'oncall-game-otlp');
    assert.notEqual(attr(r, 'service.version'), '0.1.0');
  }
  assert.equal(new Set(rs.map((r) => attr(r, 'service.version'))).size, 3);
});

test('building twice gives the same answers and the same grade (the key comes from the seed alone, so a batch sent twice cannot change it)', () => {
  for (const seed of SEEDS) {
    const a = buildScenario('who-deployment', { ...S, seed });
    const b = buildScenario('who-deployment', { ...S, seed });
    assert.deepEqual(b.answers, a.answers);
    assert.equal(b.grade('deployment', a.answers.deployment), 'pass');
  }
});

test('the trace is small, deterministic and shares one trace id; the link keeps the attempt filter', () => {
  const a = buildScenario('who-deployment', S);
  const spans = a.batches.flatMap((b) => b.body.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans)));
  assert.ok(spans.length >= 3 && spans.length <= 6);
  assert.equal(new Set(spans.map((s) => s.traceId)).size, 1);
  assert.deepEqual(buildScenario('who-deployment', S).batches, a.batches);
  assert.equal(a.linkParams.attemptId, S.attemptId);
  assert.deepEqual(a.probeSignals, ['traces']);
});

test('grading: the one deployment name in the value is read whatever surrounds it; a decoy fails; none or several is inconclusive and free (answer-text.mjs)', () => {
  for (const seed of SEEDS) {
    const a = buildScenario('who-deployment', { ...S, seed });
    const x = a.answers.deployment;
    const decoy = DEPLOYMENTS.find((d) => d !== x);
    for (const v of [x, `${x}.`, `${x},`, `"${x}"`, `'${x}'`, `\`${x}\``, `\u201c${x}\u201d`, `k8s.deployment.name=${x}`, `${x}\u200b`, `${x.slice(0, 3)}\u200b${x.slice(3)}`, `it is ${x}`, `  ${x.toUpperCase()}\n`]) assert.equal(a.grade('deployment', v), 'pass', `${seed} ${JSON.stringify(v)}`);
    for (const v of [decoy, `${decoy}.`, `it is ${decoy}`, 'edge-api', 'ledger', 'notifications']) assert.equal(a.grade('deployment', v), 'fail', `${seed} ${JSON.stringify(v)}`);
    for (const v of [`${x} and ${decoy}`, `${x}--tail`, `_${x}`, 'not sure', '', '  ', FALLBACK_SERVICE, `${x}-5d8f7c9b6-x2k4`, `${x}-5d8f7c9b6`, 9, null]) assert.equal(a.grade('deployment', v), 'inconclusive', `${seed} ${JSON.stringify(v)}`);
    assert.equal(a.grade('other', x), 'inconclusive');
    assert.equal(a.normalise('deployment', `"${decoy.toUpperCase()}".`), decoy);
    assert.equal(a.normalise('deployment', `${x} ${decoy}`), '');
  }
});

test('grading: a pod name or the namespace typed instead of the deployment is a fail, for every seed; a deployment beside it decides (answer-text.mjs)', () => {
  const pod = (d) => `${d}-7q6djz54d-hqmb5`;
  for (const seed of SEEDS) {
    const a = buildScenario('who-deployment', { ...S, seed });
    const x = a.answers.deployment;
    const decoy = DEPLOYMENTS.find((d) => d !== x);
    const real = resources(a.batches).map((r) => attr(r, 'k8s.pod.name')).find((p) => p.startsWith(`${x}-`));
    for (const v of [pod(x), pod(decoy), real, `k8s.pod.name=${pod(decoy)}`, `"${pod(decoy)}".`, 'comms', 'k8s.namespace.name=comms', 'Comms.', `${pod(decoy)} comms`]) assert.equal(a.grade('deployment', v), 'fail', `${seed} ${JSON.stringify(v)}`);
    // The whole pod name with its deployment: the deployment is the answer (the pod is context); a wrong deployment beside a pod still fails.
    for (const v of [`${real} ${x}`, `${x} (${real})`, `k8s.pod.name=${real}, deployment ${x}`, `comms ${x}`]) assert.equal(a.grade('deployment', v), 'pass', `${seed} ${JSON.stringify(v)}`);
    assert.equal(a.grade('deployment', `${real} ${decoy}`), 'fail');
    assert.equal(a.grade('deployment', `${x} ${decoy} ${pod(decoy)}`), 'inconclusive');
    assert.equal(a.normalise('deployment', 'COMMS'), 'comms');
  }
  assert.equal(buildScenario('who-deployment', S).grade('deployment', 'comms-7q6djz54d-hqmb5'), 'inconclusive', 'a pod of no pool deployment is no name');
});

test('normalise: a wrong name charges one stable key per kind, whatever pod, text order or spelling; semconv keys are unchanged', () => {
  const a = buildScenario('who-deployment', S);
  const [d1, d2] = DEPLOYMENTS.filter((d) => d !== a.answers.deployment);
  const pod1 = `${d1}-7q6djz54d-hqmb5`;
  const pod2 = `${d1}-2b4c5d6f7-xzv98`;
  assert.equal(a.normalise('deployment', pod1), `pod:${d1}`);
  assert.equal(a.normalise('deployment', pod2), a.normalise('deployment', pod1), 'two pods of one decoy are one charge');
  assert.equal(a.normalise('deployment', `k8s.pod.name=${pod2}.`), `pod:${d1}`);
  assert.notEqual(a.normalise('deployment', `${d2}-7q6djz54d-hqmb5`), a.normalise('deployment', pod1), 'another deployment is another charge');
  assert.equal(a.normalise('deployment', `comms ${pod1}`), a.normalise('deployment', `${pod1} comms`), 'text order does not pick the key');
  assert.equal(a.normalise('deployment', `${pod1} comms`), 'comms', 'the list order does: the namespace is first');
  assert.equal(a.normalise('deployment', 'k8s.namespace.name=COMMS'), 'comms');
  assert.equal(a.normalise('deployment', d1.toUpperCase()), d1, 'a known name keys as itself');
});
