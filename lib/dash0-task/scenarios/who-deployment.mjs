// The seeded task of the `who-is-talking` boss (#509 P9.1): one small trace whose middle service sends no service.name of its own, so
// the SDK fell back to `unknown_service:node`, and whose resource still names the Kubernetes deployment. The answer is that
// deployment's name, drawn from a pool of invented names by the seed; the other services in the trace carry other names from the same
// pool, so no pool name is a free guess. SERVER ONLY. Drafts only: lib/dash0-task/scenario.mjs stamps and encodes, and gives each
// batch its own resource (one batch per service).
// Spec: https://opentelemetry.io/docs/specs/semconv/registry/attributes/service/ (the unknown_service fallback),
// https://opentelemetry.io/docs/specs/semconv/registry/attributes/k8s/ (k8s.deployment.name: the name of the Deployment).
// Everything below, the names, the pod suffixes and the span names, is invented for this game.
import { GRADE, hex, prng } from '../../incident-lab.mjs';
import { GRADER, SIGNAL } from './kinds.mjs';

export const QUESTION = Object.freeze({ deployment: 'deployment' });
export const FALLBACK_SERVICE = 'unknown_service:node';
export const NAMESPACE = 'comms';
// Invented, plausible and all lower case. The answer and the two decoys are drawn without repeats, so they always differ.
export const DEPLOYMENTS = Object.freeze([
  'notifications', 'mail-relay', 'push-gateway', 'sms-bridge', 'digest-builder', 'inbox-sync', 'webhook-fanout', 'template-render', 'receipts', 'preferences',
]);
const POD_ALPHABET = [...'bcdfghjklmnpqrstvwxz2456789'];
const UINT32 = 2 ** 32;

const podOf = (rnd, deployment) => `${deployment}-${Array.from({ length: 9 }, () => rnd.pick(POD_ALPHABET)).join('')}-${Array.from({ length: 5 }, () => rnd.pick(POD_ALPHABET)).join('')}`;
const resourceOf = (rnd, service, deployment) => ({
  'service.name': service,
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
    const gateway = { traceId, spanId: rootId, name: 'POST /v1/notify', kind: 'server', startMs: t0, endMs: t0 + 60 };
    const handler = { traceId, spanId: handlerId, parentSpanId: rootId, name: 'notify.dispatch', kind: 'server', startMs: t0 + 5, endMs: t0 + 55 };
    const publish = { traceId, spanId: publishId, parentSpanId: handlerId, name: 'notify.enqueue', kind: 'producer', startMs: t0 + 10, endMs: t0 + 30 };
    const send = { traceId, spanId: sendId, parentSpanId: handlerId, name: 'mail.send', kind: 'client', startMs: t0 + 32, endMs: t0 + 52 };
    return {
      batches: [
        { signal: SIGNAL.traces, resource: resourceOf(rnd, 'edge-api', upstream), drafts: [gateway] },
        { signal: SIGNAL.traces, resource: { ...resourceOf(rnd, FALLBACK_SERVICE, answer), 'process.executable.name': 'node', 'telemetry.sdk.language': 'nodejs', 'service.version': '5.2.0' }, drafts: [handler, publish] },
        { signal: SIGNAL.traces, resource: resourceOf(rnd, 'mailer', downstream), drafts: [send] },
      ],
      answers: { [QUESTION.deployment]: answer },
    };
  },
  // Trimmed and case-insensitive; an empty or unreadable answer is inconclusive, any other name (a decoy included) is a fail.
  grade(question, value, { answers }) {
    if (question !== QUESTION.deployment || typeof value !== 'string' || typeof answers?.[question] !== 'string') return GRADE.inconclusive;
    const v = value.trim().toLowerCase();
    return v === '' ? GRADE.inconclusive : v === answers[question].toLowerCase() ? GRADE.pass : GRADE.fail;
  },
  normalise: (question, value) => String(value ?? '').trim().toLowerCase(),
});
