// The seeded task of the `who-is-talking` boss (#509 P9.1): one small trace whose middle service sends no service.name of its own, so
// the SDK fell back to `unknown_service:node`, and whose resource still names the Kubernetes deployment. The answer is that
// deployment's name, drawn from a pool of invented names by the seed; the other services in the trace carry other names from the same
// pool, so no pool name is a free guess. SERVER ONLY. Drafts only: lib/dash0-task/scenario.mjs stamps and encodes, and gives each
// batch its own resource (one batch per service).
// Spec: https://opentelemetry.io/docs/specs/semconv/registry/attributes/service/ (the unknown_service fallback),
// https://opentelemetry.io/docs/specs/semconv/registry/attributes/k8s/ (k8s.deployment.name: the name of the Deployment).
// Everything below, the names, the pod suffixes and the span names, is invented for this game.
import { GRADE, hex, prng } from '../../incident-lab.mjs';
import { readName } from './answer-text.mjs';
import { GRADER, SIGNAL } from './kinds.mjs';

export const QUESTION = Object.freeze({ deployment: 'deployment' });
export const FALLBACK_SERVICE = 'unknown_service:node';
export const NAMESPACE = 'comms';
// Invented, plausible and all lower case. `notifications`, the deployment the player names in the incident steps, is never in it (test/who-is-talking-dash0.test.mjs). The answer and the two decoys are drawn without repeats, so they always differ.
export const DEPLOYMENTS = Object.freeze([
  'mail-relay', 'push-gateway', 'sms-bridge', 'digest-builder', 'inbox-sync', 'webhook-fanout', 'template-render', 'receipts', 'preferences',
]);
// The names a player can read in the trace: the pool, the two fixed services around it and the deployment of the incident steps. Only these count as an answer (answer-text.mjs).
const NAMES = Object.freeze([...DEPLOYMENTS, 'edge-api', 'ledger', 'notifications']);
// Names the player can read in the trace and may type by mistake instead of the deployment: the namespace, and a pod name of any pool deployment
// (`<deployment>-<9>-<5>`, the shape podOf builds). They grade as a fail, the same for every seed, so an input is never graded differently
// for the answer it is checked against (answer-text.mjs). Each reads as one stable key (`comms`, `pod:<deployment>`), so every pod of a deployment is one charge.
const WRONG = Object.freeze([{ test: NAMESPACE, key: NAMESPACE }, ...DEPLOYMENTS.map((d) => ({ test: new RegExp(`^${d}-[a-z0-9]{9}-[a-z0-9]{5}$`), key: `pod:${d}` }))]);
const POD_ALPHABET = [...'bcdfghjklmnpqrstvwxz2456789'];
const UINT32 = 2 ** 32;

const podOf = (rnd, deployment) => `${deployment}-${Array.from({ length: 9 }, () => rnd.pick(POD_ALPHABET)).join('')}-${Array.from({ length: 5 }, () => rnd.pick(POD_ALPHABET)).join('')}`;
// The game's own default resource is a browser SDK; these services are back ends, each with its own version, never the game's.
const resourceOf = (rnd, service, deployment, version) => ({
  'service.name': service,
  'service.version': version,
  'telemetry.sdk.name': 'opentelemetry',
  'telemetry.sdk.language': 'nodejs',
  'telemetry.sdk.version': '1.30.1',
  'k8s.namespace.name': NAMESPACE,
  'k8s.deployment.name': deployment,
  'k8s.pod.name': podOf(rnd, deployment),
});

export default Object.freeze({
  grader: GRADER.seeded,
  questions: QUESTION,
  // The player has not met attempt filtering yet in Act 1, so the link keeps the game.attempt.id filter and the step names no attribute.
  link: Object.freeze({ target: 'traces', filtered: true }),
  build({ seed, t0 }) {
    if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32) throw new TypeError('seed must be an integer in 0..2^32-1');
    const rnd = prng(seed);
    const left = [...DEPLOYMENTS];
    const draw = () => left.splice(rnd.int(0, left.length - 1), 1)[0];
    const answer = draw();
    const upstream = draw();
    const downstream = draw();
    const traceId = hex(rnd.bytes(16));
    const ids = Array.from({ length: 4 }, () => hex(rnd.bytes(8)));
    const [rootId, handlerId, publishId, sendId] = ids;
    const gateway = { traceId, spanId: rootId, name: 'POST /v1/items', kind: 'server', startMs: t0, endMs: t0 + 60 };
    const handler = { traceId, spanId: handlerId, parentSpanId: rootId, name: 'items.process', kind: 'server', startMs: t0 + 5, endMs: t0 + 55 };
    const publish = { traceId, spanId: publishId, parentSpanId: handlerId, name: 'items.enqueue', kind: 'producer', startMs: t0 + 10, endMs: t0 + 30 };
    const send = { traceId, spanId: sendId, parentSpanId: handlerId, name: 'ledger.write', kind: 'client', startMs: t0 + 32, endMs: t0 + 52 };
    return {
      batches: [
        { signal: SIGNAL.traces, resource: resourceOf(rnd, 'edge-api', upstream, '2.9.1'), drafts: [gateway] },
        { signal: SIGNAL.traces, resource: { ...resourceOf(rnd, FALLBACK_SERVICE, answer, '5.2.0'), 'process.executable.name': 'node' }, drafts: [handler, publish] },
        { signal: SIGNAL.traces, resource: resourceOf(rnd, 'ledger', downstream, '1.14.0'), drafts: [send] },
      ],
      answers: { [QUESTION.deployment]: answer },
    };
  },
  // The typed value is read by answer-text.mjs: exactly one deployment name in it is graded (pass or fail, any case, quotes and a full stop
  // ignored); none or several is inconclusive and free. A pod name or the namespace alone is a fail; with a deployment name beside it, the deployment decides.
  grade(question, value, { answers }) {
    const v = readName(value, NAMES, WRONG);
    if (question !== QUESTION.deployment || v === '' || typeof answers?.[question] !== 'string') return GRADE.inconclusive;
    return v === answers[question].toLowerCase() ? GRADE.pass : GRADE.fail;
  },
  normalise: (question, value) => readName(value, NAMES, WRONG),
});
