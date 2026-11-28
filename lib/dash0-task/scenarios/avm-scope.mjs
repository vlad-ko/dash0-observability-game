// The seeded task of the `auto-vs-manual` level (#509 P9.2): one small trace of one back-end service, `cart`. Its fetch call to the
// inventory service shows up twice as a CLIENT span, the second nested inside the first, as step 2 of the level teaches: ONE
// instrumentation (`@opentelemetry/instrumentation-undici`) registered twice, once by the operator's agent and once by the app's own
// tracing.js. Both spans therefore carry the same scope name and differ only in `otel.scope.version`, the version of the copy of the
// package that made them. The answers are the scope version of the outer span and of the inner one, each drawn by the seed. One more
// outgoing call, a database query, has a single CLIENT span from another instrumentation; the SERVER span comes from the HTTP
// instrumentation and two INTERNAL spans from the service's own tracer. Every scope version in the trace is different. SERVER ONLY.
// Drafts only: lib/dash0-task/scenario.mjs stamps and encodes, and gives each batch its own scope (a batch is one resource and one scope).
// Spec: https://opentelemetry.io/docs/concepts/instrumentation-scope/ (the scope is the logical unit of software the telemetry is
// associated with), https://opentelemetry.io/docs/specs/otel/common/instrumentation-scope/ (the most common choice is the name and
// version of the instrumentation library), https://opentelemetry.io/docs/specs/semconv/http/http-spans/ (an HTTP client span has kind
// CLIENT and, with no route template to use, is named by the request method, such as GET),
// https://opentelemetry.io/docs/specs/semconv/database/database-spans/ (a database client span has kind CLIENT).
// Dash0 docs: https://www.dash0.com/docs/dash0/opentelemetry/semconvs/attributes/span (the scope is the span attributes
// otel.scope.name and otel.scope.version).
// Invented for this game: the service, its versions, the span names of the manual and database spans and every scope version.
import { GRADE, hex, prng } from '../../incident-lab.mjs';
import { GRADER, SIGNAL } from './kinds.mjs';

export const QUESTION = Object.freeze({ outerVersion: 'outerVersion', innerVersion: 'innerVersion' });
const PREFIX = '@opentelemetry/instrumentation-';
// The one instrumentation both twins come from: the level's step 2 is about fetch, and undici is what the global fetch goes through.
export const TWIN_SCOPE_NAME = `${PREFIX}undici`;
export const SERVER_SCOPE_NAME = `${PREFIX}http`;
export const SIDE_SCOPE_NAME = `${PREFIX}pg`;
export const MANUAL_SCOPE = Object.freeze({ name: 'cart-service', version: '3.4.0' });
// Realistic 0.x versions of an instrumentation package. A trace uses four of them, drawn without repeats, so no two scopes share one
// and none is the service's own 3.4.0 (no candidate has a major of 3). None appears under content/ (test/auto-vs-manual-dash0.test.mjs).
export const VERSIONS = Object.freeze(Array.from({ length: 30 * 4 }, (_, i) => `0.${30 + Math.floor(i / 4)}.${i % 4}`));
const UINT32 = 2 ** 32;

// A back end, never the game's own browser default resource.
const RESOURCE = Object.freeze({
  'service.name': 'cart',
  'service.version': MANUAL_SCOPE.version,
  'telemetry.sdk.name': 'opentelemetry',
  'telemetry.sdk.language': 'nodejs',
  'telemetry.sdk.version': '1.30.1',
  'process.runtime.name': 'nodejs',
});

// The version as the player may type it: trimmed, any case, and an optional leading v.
const canon = (value) => String(value ?? '').trim().toLowerCase().replace(/^v(?=\d)/, '');

export default Object.freeze({
  grader: GRADER.seeded,
  questions: QUESTION,
  // The player has not met attempt filtering by name here, so the link keeps the game.attempt.id filter and the step names no attribute for it.
  link: Object.freeze({ target: 'traces', filtered: true }),
  build({ seed, t0 }) {
    if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32) throw new TypeError('seed must be an integer in 0..2^32-1');
    const rnd = prng(seed);
    const left = [...VERSIONS];
    const draw = () => left.splice(rnd.int(0, left.length - 1), 1)[0];
    const [outerVersion, innerVersion, sideVersion, serverVersion] = [draw(), draw(), draw(), draw()];
    const traceId = hex(rnd.bytes(16));
    const [rootId, validateId, discountId, outerId, innerId, queryId] = Array.from({ length: 6 }, () => hex(rnd.bytes(8)));
    const span = (spanId, parentSpanId, name, kind, from, to) => ({ traceId, spanId, ...(parentSpanId ? { parentSpanId } : {}), name, kind, startMs: t0 + from, endMs: t0 + to });
    const batch = (scope, drafts) => ({ signal: SIGNAL.traces, resource: RESOURCE, scope, drafts });
    return {
      batches: [
        batch({ name: SERVER_SCOPE_NAME, version: serverVersion }, [span(rootId, null, 'POST /cart/checkout', 'server', 0, 90)]),
        batch(MANUAL_SCOPE, [span(validateId, rootId, 'cart.validate', 'internal', 4, 14), span(discountId, rootId, 'applyLoyaltyDiscount', 'internal', 16, 26)]),
        batch({ name: TWIN_SCOPE_NAME, version: outerVersion }, [span(outerId, rootId, 'GET', 'client', 30, 70)]),
        batch({ name: TWIN_SCOPE_NAME, version: innerVersion }, [span(innerId, outerId, 'GET', 'client', 32, 68)]),
        batch({ name: SIDE_SCOPE_NAME, version: sideVersion }, [span(queryId, rootId, 'SELECT carts', 'client', 72, 86)]),
      ],
      answers: { [QUESTION.outerVersion]: outerVersion, [QUESTION.innerVersion]: innerVersion },
    };
  },
  // Trimmed, case-insensitive, an optional leading v; an empty or unreadable answer is inconclusive, any other value is a fail.
  grade(question, value, { answers }) {
    if (!Object.values(QUESTION).includes(question) || typeof value !== 'string' || typeof answers?.[question] !== 'string') return GRADE.inconclusive;
    const v = canon(value);
    return v === '' ? GRADE.inconclusive : v === canon(answers[question]) ? GRADE.pass : GRADE.fail;
  },
  normalise: (question, value) => canon(value),
});
