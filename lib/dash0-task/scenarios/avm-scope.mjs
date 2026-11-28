// The seeded task of the `auto-vs-manual` level (#509 P9.2): one small trace of one back-end service. A few spans come from the
// service's own tracer (manual), the SERVER span from the HTTP instrumentation, and one outgoing call shows up twice as a CLIENT span,
// the second nested inside the first, each from a different instrumentation. The answer is the instrumentation scope name of the
// inner one, so exactly one span is right; one more outgoing call has a single CLIENT span from a third instrumentation. SERVER ONLY.
// Drafts only: lib/dash0-task/scenario.mjs stamps and encodes, and gives each batch its own scope (a batch is one resource and one scope).
// Spec: https://opentelemetry.io/docs/concepts/instrumentation-scope/ (the scope is the logical unit of software the telemetry is
// associated with), https://opentelemetry.io/docs/specs/otel/common/instrumentation-scope/ (the most common choice is the name and
// version of the instrumentation library). Dash0 docs: its span attribute reference lists the scope as the attributes otel.scope.name
// and otel.scope.version.
// Invented for this game: the service, its version, the span names and every scope version. The scope names in the pool are the package
// names of real JavaScript instrumentations that the level's own text never names (test/auto-vs-manual-dash0.test.mjs).
import { GRADE, hex, prng } from '../../incident-lab.mjs';
import { GRADER, SIGNAL } from './kinds.mjs';

export const QUESTION = Object.freeze({ scope: 'scope' });
const PREFIX = '@opentelemetry/instrumentation-';
// Client-side instrumentations, none of which the level's steps name (`undici`, `http`, `express`, `pg`, `redis`, `mongodb`, `graphql`,
// `kafka`, `grpc` and `aws` all appear there, so none is here). Three are drawn without repeats: the inner CLIENT span (the answer), the
// outer one, and the single CLIENT span of the other call, so the answer differs from every decoy.
export const CLIENT_SCOPES = Object.freeze(
  ['mysql2', 'mysql', 'knex', 'amqplib', 'memcached', 'cassandra-driver', 'tedious', 'oracledb', 'dns', 'net'].map((n) => `${PREFIX}${n}`),
);
// The scopes that are never an answer: the HTTP instrumentation for the SERVER span, and the service's own tracer.
export const SERVER_SCOPE = Object.freeze({ name: `${PREFIX}http`, version: '0.57.1' });
export const MANUAL_SCOPE = Object.freeze({ name: 'cart-service', version: '3.4.0' });
const UINT32 = 2 ** 32;

// A back end, never the game's own browser default resource.
const RESOURCE = Object.freeze({
  'service.name': 'cart',
  'service.version': '3.4.0',
  'telemetry.sdk.name': 'opentelemetry',
  'telemetry.sdk.language': 'nodejs',
  'telemetry.sdk.version': '1.30.1',
  'process.runtime.name': 'nodejs',
});

export default Object.freeze({
  grader: GRADER.seeded,
  questions: QUESTION,
  // The player has not met attempt filtering by name here, so the link keeps the game.attempt.id filter and the step names no attribute for it.
  link: Object.freeze({ target: 'traces', filtered: true }),
  build({ seed, t0 }) {
    if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32) throw new TypeError('seed must be an integer in 0..2^32-1');
    const rnd = prng(seed);
    const left = [...CLIENT_SCOPES];
    const draw = () => ({ name: left.splice(rnd.int(0, left.length - 1), 1)[0], version: `0.${rnd.int(30, 59)}.${rnd.int(0, 3)}` });
    const inner = draw();
    const outer = draw();
    const side = draw();
    const traceId = hex(rnd.bytes(16));
    const [rootId, validateId, discountId, reserveOuterId, reserveInnerId, loadId] = Array.from({ length: 6 }, () => hex(rnd.bytes(8)));
    const span = (spanId, parentSpanId, name, kind, from, to) => ({ traceId, spanId, ...(parentSpanId ? { parentSpanId } : {}), name, kind, startMs: t0 + from, endMs: t0 + to });
    return {
      batches: [
        { signal: SIGNAL.traces, resource: RESOURCE, scope: SERVER_SCOPE, drafts: [span(rootId, null, 'POST /cart/checkout', 'server', 0, 90)] },
        {
          signal: SIGNAL.traces, resource: RESOURCE, scope: MANUAL_SCOPE,
          drafts: [span(validateId, rootId, 'cart.validate', 'internal', 4, 14), span(discountId, rootId, 'applyLoyaltyDiscount', 'internal', 16, 26)],
        },
        { signal: SIGNAL.traces, resource: RESOURCE, scope: outer, drafts: [span(reserveOuterId, rootId, 'inventory.reserve', 'client', 30, 70)] },
        { signal: SIGNAL.traces, resource: RESOURCE, scope: inner, drafts: [span(reserveInnerId, reserveOuterId, 'inventory.reserve', 'client', 32, 68)] },
        { signal: SIGNAL.traces, resource: RESOURCE, scope: side, drafts: [span(loadId, rootId, 'carts.load', 'client', 72, 86)] },
      ],
      answers: { [QUESTION.scope]: inner.name },
    };
  },
  // Trimmed and case-insensitive; an empty or unreadable answer is inconclusive, any other name (a decoy included) is a fail.
  grade(question, value, { answers }) {
    if (question !== QUESTION.scope || typeof value !== 'string' || typeof answers?.[question] !== 'string') return GRADE.inconclusive;
    const v = value.trim().toLowerCase();
    return v === '' ? GRADE.inconclusive : v === answers[question].toLowerCase() ? GRADE.pass : GRADE.fail;
  },
  normalise: (question, value) => String(value ?? '').trim().toLowerCase(),
});
