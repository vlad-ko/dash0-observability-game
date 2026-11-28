// The scenario registry of the task server (#509 P9.0): every task is one module under lib/dash0-task/scenarios/, and
// lib/dash0-task/scenario.mjs stamps, encodes and checks them all in one place.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answersFrom, buildIncident } from '../lib/incident-lab.mjs';
import { encodeResourceSpans, RESOURCE_ATTRIBUTES, SERVICE_NAME, SERVICE_VERSION } from '../lib/otlp/encode.mjs';
import * as scenario from '../lib/dash0-task/scenario.mjs';
import { batchResourceProblems, batchScopeProblems, SCENARIOS, scenarioProblems } from '../lib/dash0-task/scenarios/index.mjs';
import { stampFor } from '../lib/dash0-task/stamp.mjs';
import metricsOnly, { METRICS_ID } from './fixtures/scenario-metrics.mjs';
import twoSignals, { TWO_SIGNALS_ID } from './fixtures/scenario-two-signals.mjs';

const S = { seed: 12345, t0: 1_800_000_000_000, tag: 'abcdefghij', attemptId: '0123456789abcdef' };
const SEEDS = [0, 1, 12345, 2 ** 32 - 1];
const { buildScenario } = scenario;
const seededIds = Object.keys(SCENARIOS).filter((id) => SCENARIOS[id].grader === 'seeded');

function stamps(body) {
  const lists = [];
  for (const r of body.resourceSpans ?? []) for (const s of r.scopeSpans) for (const x of s.spans) lists.push(x.attributes);
  for (const r of body.resourceLogs ?? []) for (const s of r.scopeLogs) for (const x of s.logRecords) lists.push(x.attributes);
  for (const r of body.resourceMetrics ?? []) for (const s of r.scopeMetrics) for (const m of s.metrics) for (const x of (m.gauge ?? m.sum).dataPoints) lists.push(x.attributes);
  return lists;
}
const countRecords = (batches) => batches.reduce((n, b) => n + stamps(b.body).length, 0);

test('1. the registry and TASKS agree: ids, graders and question ids', () => {
  assert.deepEqual(Object.keys(scenario.TASKS).sort(), Object.keys(SCENARIOS).sort());
  for (const id of Object.keys(SCENARIOS)) {
    assert.equal(scenario.TASKS[id].grader, SCENARIOS[id].grader, id);
    if (SCENARIOS[id].grader === 'seeded') assert.deepEqual(Object.keys(SCENARIOS[id].questions).sort(), Object.keys(buildScenario(id, S).answers).sort(), id);
  }
  assert.equal(scenario.MAX_RECORDS_PER_ATTEMPT, 200);
});

function checkBuilt(build, id) {
  for (const seed of SEEDS) {
    const args = { ...S, seed };
    const a = build(args);
    const again = build(args);
    for (const part of ['batches', 'answers', 'linkParams', 'probeSignals']) assert.deepEqual(again[part], a[part], `${id} seed ${seed}: ${part} is deterministic`);
    const want = stampFor({ ...args, taskId: id });
    const lists = a.batches.flatMap((b) => stamps(b.body));
    assert.ok(lists.length > 0, `${id}: sends something`);
    for (const attrs of lists) {
      for (const [key, value] of Object.entries(want)) assert.equal(attrs.find((x) => x.key === key)?.value?.stringValue, value, `${id}: ${key}`);
    }
    assert.ok(countRecords(a.batches) <= scenario.MAX_RECORDS_PER_ATTEMPT, `${id}: within the record budget`);
    assert.deepEqual(a.probeSignals, [...new Set(a.batches.map((b) => b.signal))].sort(), `${id}: probeSignals`);
  }
}

test('2. every seeded scenario is deterministic, stamped on every record, within budget, and names its probe signals', () => {
  for (const id of seededIds) checkBuilt((args) => buildScenario(id, args), id);
  checkBuilt((args) => scenario.buildScenarioFrom(twoSignals, { ...args, taskId: TWO_SIGNALS_ID }), TWO_SIGNALS_ID);
  checkBuilt((args) => scenario.buildScenarioFrom(metricsOnly, { ...args, taskId: METRICS_ID }), METRICS_ID);
  const metrics = scenario.buildScenarioFrom(metricsOnly, { ...S, taskId: METRICS_ID });
  assert.equal(stamps(metrics.batches[0].body).length, 5, 'every data point of every metric is walked');
  const two = scenario.buildScenarioFrom(twoSignals, { ...S, taskId: TWO_SIGNALS_ID });
  assert.deepEqual(two.probeSignals, ['logs', 'traces']);
  assert.deepEqual(two.batches.map((b) => b.signal), ['traces', 'logs']);
});

test('3. every seeded scenario grades its own answer pass, another seed fail, and an empty value inconclusive', () => {
  for (const id of seededIds) {
    const a = buildScenario(id, S);
    for (const q of Object.keys(a.answers)) {
      assert.equal(a.grade(q, a.answers[q]), 'pass', `${id} ${q}`);
      let other;
      for (let seed = 0; seed < 64 && other === undefined; seed++) {
        const v = buildScenario(id, { ...S, seed }).answers[q];
        if (String(v) !== String(a.answers[q])) other = v;
      }
      assert.notEqual(other, undefined, `${id} ${q}: some seed gives another answer`);
      assert.equal(a.grade(q, other), 'fail', `${id} ${q}`);
      assert.equal(a.grade(q, ''), 'inconclusive', `${id} ${q}`);
    }
  }
});

test('4. its-us-find: the batch, the answers, the charge keys and the link are what they were before the registry', () => {
  const a = buildScenario('its-us-find', S);
  const { spans } = buildIncident(S.seed, { now: () => S.t0 });
  const body = encodeResourceSpans(spans, {
    resource: RESOURCE_ATTRIBUTES,
    scope: { name: SERVICE_NAME, version: SERVICE_VERSION },
    stamp: stampFor({ ...S, taskId: 'its-us-find' }),
  });
  assert.deepEqual(a.batches, [{ signal: 'traces', body }]);
  assert.deepEqual(a.answers, answersFrom(spans));
  assert.equal(a.normalise('retryCount', ' 02 '), '2');
  assert.equal(a.normalise('faultCode', ' AbC '), 'abc');
  assert.equal(a.linkParams.target, 'traces');
  assert.equal('attemptId' in a.linkParams, false);
  assert.deepEqual(a.linkParams, { target: 'traces', fromMs: S.t0 - scenario.LINK_LEAD_MS, toMs: S.t0 + scenario.LINK_WINDOW_MS });
});

test('5. the link follows the declaration of each scenario', () => {
  for (const id of Object.keys(SCENARIOS)) {
    const { linkParams } = buildScenario(id, S);
    assert.equal(linkParams.target, SCENARIOS[id].link.target, id);
    assert.equal('attemptId' in linkParams, SCENARIOS[id].link.filtered, id);
  }
  assert.equal(SCENARIOS['connect-test-span'].link.filtered, true);
  assert.equal(SCENARIOS['its-us-find'].link.filtered, false);
  assert.equal(twoSignals.grader, 'seeded');
  assert.equal(twoSignals.link.filtered, true);
  assert.equal('attemptId' in scenario.buildScenarioFrom(twoSignals, { ...S, taskId: TWO_SIGNALS_ID }).linkParams, true);
});

test('a readback scenario sends nothing and still names the signal its probe looks in', () => {
  const c = buildScenario('connect-test-span', S);
  assert.deepEqual(c.batches, []);
  assert.equal(c.answers, null);
  assert.deepEqual(c.probeSignals, ['traces']);
  assert.throws(() => buildScenario('nope', S), RangeError);
});

test('a scenario over the record budget is refused, never sent', () => {
  const big = { ...twoSignals, build: () => ({ batches: [{ signal: 'logs', drafts: Array.from({ length: scenario.MAX_RECORDS_PER_ATTEMPT + 1 }, () => ({ timeMs: 1, severity: 'info', body: 'x' })) }], answers: { code: 'x' } }) };
  assert.throws(() => scenario.buildScenarioFrom(big, { ...S, taskId: TWO_SIGNALS_ID }), RangeError);
});

const logs = (n) => ({ ...twoSignals, build: () => ({ batches: [{ signal: 'logs', drafts: Array.from({ length: n }, () => ({ timeMs: 1, severity: 'info', body: 'x' })) }], answers: { code: 'x' } }) });

test('exactly MAX_RECORDS_PER_ATTEMPT records build, one more does not', () => {
  const max = scenario.MAX_RECORDS_PER_ATTEMPT;
  assert.equal(countRecords(scenario.buildScenarioFrom(logs(max), { ...S, taskId: TWO_SIGNALS_ID }).batches), max);
  assert.throws(() => scenario.buildScenarioFrom(logs(max + 1), { ...S, taskId: TWO_SIGNALS_ID }), RangeError);
});

test('the budget counts metric points, not metrics', () => {
  const points = (n) => Array.from({ length: n }, (_, i) => ({ value: i, timeMs: i }));
  const big = { ...metricsOnly, build: () => ({ batches: [{ signal: 'metrics', drafts: [{ name: 'a', type: 'gauge', points: points(101) }, { name: 'b', type: 'gauge', points: points(101) }] }], answers: { code: 'x' } }) };
  assert.throws(() => scenario.buildScenarioFrom(big, { ...S, taskId: METRICS_ID }), RangeError);
});

test('every registered module and fixture declares what the server reads, and a gap is named', () => {
  for (const [id, m] of Object.entries(SCENARIOS)) assert.deepEqual(scenarioProblems(m), [], id);
  assert.deepEqual(scenarioProblems(twoSignals), []);
  assert.deepEqual(scenarioProblems(metricsOnly), []);
  const { normalise, ...noNormalise } = twoSignals;
  assert.deepEqual(scenarioProblems(noNormalise), ['normalise must be a function']);
  assert.deepEqual(scenarioProblems({ ...SCENARIOS['connect-test-span'], readsBack: [] }), ['a readback scenario needs readsBack']);
  assert.deepEqual(scenarioProblems({ ...SCENARIOS['its-us-find'], link: { target: 'traces' } }), ['link needs a target and filtered']);
  assert.ok(scenarioProblems({}).length > 0);
});

const withResource = (resource) => ({
  ...twoSignals,
  build: ({ t0 }) => ({ batches: [{ signal: 'traces', resource, drafts: [{ traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), name: 'x', startMs: t0, endMs: t0 + 1 }] }], answers: { code: 'x' } }),
});
const resourceOf = (m) => scenario.buildScenarioFrom(m, { ...S, taskId: TWO_SIGNALS_ID }).batches[0].body.resourceSpans[0].resource.attributes;
const valueOf = (list, key) => list.find((a) => a.key === key)?.value?.stringValue;

test('a batch may carry its own resource: it goes over the game defaults, the defaults it does not name stay, and the stamp stays on the records', () => {
  const none = resourceOf(withResource(undefined));
  assert.deepEqual(none.map((a) => a.key), Object.keys(RESOURCE_ATTRIBUTES), 'no resource: exactly the defaults');
  const own = resourceOf(withResource({ 'service.name': 'unknown_service:node', 'k8s.deployment.name': 'receipts' }));
  assert.equal(valueOf(own, 'service.name'), 'unknown_service:node');
  assert.equal(valueOf(own, 'k8s.deployment.name'), 'receipts');
  assert.equal(valueOf(own, 'telemetry.sdk.name'), RESOURCE_ATTRIBUTES['telemetry.sdk.name'], 'a default it does not name stays');
  assert.equal(own.filter((a) => a.key === 'service.name').length, 1, 'overridden, not doubled');
  const built = scenario.buildScenarioFrom(withResource({ 'k8s.pod.name': 'p' }), { ...S, taskId: TWO_SIGNALS_ID });
  for (const attrs of stamps(built.batches[0].body)) assert.equal(valueOf(attrs, 'game.attempt.id'), S.attemptId);
});

test('a batch resource that could name a player or break the envelope is refused, never sent', () => {
  for (const bad of [{ 'game.player.tag': 'zzzzzzzzzz' }, { 'game.attempt.id': 'x' }, [], null, 'text', { 'k8s.x': {} }, { 'k8s.x': undefined }, { 'service.name': '' }]) {
    assert.throws(() => resourceOf(withResource(bad)), TypeError, JSON.stringify(bad));
  }
  assert.deepEqual(batchResourceProblems(undefined), []);
  assert.deepEqual(batchResourceProblems({ 'k8s.pod.name': 'p', 'k8s.replicas': 3, 'k8s.ok': true }), []);
  assert.equal(batchResourceProblems({ 'game.task.id': 'x' }).length, 1);
  assert.equal(batchResourceProblems([]).length, 1);
  assert.deepEqual(batchResourceProblems({ 'k8s.x': {} }), ['the resource attribute k8s.x must be a string, number or boolean']);
  assert.deepEqual(batchResourceProblems({ 'k8s.x': undefined }), ['the resource attribute k8s.x must be a string, number or boolean']);
  assert.deepEqual(batchResourceProblems({ 'service.name': '' }), ['service.name may not be empty']);
});

const withScope = (scope) => ({
  ...twoSignals,
  build: ({ t0 }) => ({ batches: [{ signal: 'traces', ...(scope === undefined ? {} : { scope }), drafts: [{ traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), name: 'x', startMs: t0, endMs: t0 + 1 }] }], answers: { code: 'x' } }),
});
const scopeOf = (m) => scenario.buildScenarioFrom(m, { ...S, taskId: TWO_SIGNALS_ID }).batches[0].body.resourceSpans[0].scopeSpans[0].scope;

test('a batch may carry its own scope: it is encoded as given, a batch without one keeps the game scope, and the stamp stays on the records', () => {
  assert.deepEqual(scopeOf(withScope(undefined)), { name: SERVICE_NAME, version: SERVICE_VERSION }, 'no scope: byte for byte the old one');
  assert.deepEqual(scopeOf(withScope({ name: '@opentelemetry/instrumentation-mysql2', version: '0.50.0' })), { name: '@opentelemetry/instrumentation-mysql2', version: '0.50.0' });
  assert.deepEqual(scopeOf(withScope({ name: 'cart-service' })), { name: 'cart-service', version: undefined }, 'the version is optional');
  const built = scenario.buildScenarioFrom(withScope({ name: 'x', version: '1' }), { ...S, taskId: TWO_SIGNALS_ID });
  for (const attrs of stamps(built.batches[0].body)) assert.equal(valueOf(attrs, 'game.attempt.id'), S.attemptId);
});

test('a batch scope that is not a name and a version is refused, never sent', () => {
  for (const bad of [{ name: '' }, { name: 3 }, {}, { version: '1' }, { name: 'x', version: 1 }, { name: 'x', extra: 1 }, { name: 'x', attributes: {} }, [], null, 'text']) {
    assert.throws(() => scopeOf(withScope(bad)), { name: 'TypeError', message: /^a batch scope / }, JSON.stringify(bad));
  }
  assert.deepEqual(batchScopeProblems(undefined), []);
  assert.deepEqual(batchScopeProblems({ name: 'x' }), []);
  assert.deepEqual(batchScopeProblems({ name: 'x', version: '1.0.0' }), []);
  assert.deepEqual(batchScopeProblems([]), ['a batch scope must be a plain object']);
  assert.deepEqual(batchScopeProblems({ name: '' }), ['a batch scope needs a non-empty name']);
  assert.deepEqual(batchScopeProblems({ name: 'x', version: 1 }), ['a batch scope version must be a string']);
  assert.deepEqual(batchScopeProblems({ name: 'x', extra: 1 }), ['a batch scope may only carry name and version, not extra']);
});
