// The seeded task of the `auto-vs-manual` level (#509 P9.2): one small trace of one back-end service, `cart`. Its fetch call to the
// inventory service shows up twice as a CLIENT span named GET, as step 2 of the level teaches: ONE instrumentation
// (`@opentelemetry/instrumentation-undici`) registered twice, once by the operator's agent and once by the app's own tracing.js. Both
// spans start from the active context and neither is made active, so they are siblings under the SERVER span, with the same start and
// end, the same scope name, and different `otel.scope.version` values: the versions of the two copies of the package. The answer is
// those two versions, in either order, drawn by the seed. One more outgoing call, a database query, has a single CLIENT span from
// another instrumentation; the SERVER span comes from the HTTP instrumentation and two INTERNAL spans from the service's own tracer.
// Every scope version in the trace is different. Span names follow the instrumentation packages (GET for an HTTP client span, and
// pg.query:SELECT <db> for a query), except the service's own manual spans. SERVER ONLY.
// The siblings follow how instrumentation-undici works (source, not documentation: packages/instrumentation-undici/src/undici.ts in
// opentelemetry-js-contrib): it starts its span from the active context and never makes it active, so two registrations give two spans
// with the same parent.
// Drafts only: lib/dash0-task/scenario.mjs stamps and encodes, and gives each batch its own scope (a batch is one resource and one scope).
// Spec: https://opentelemetry.io/docs/concepts/instrumentation-scope/ (the scope is the logical unit of software the telemetry is
// associated with), https://opentelemetry.io/docs/specs/otel/common/instrumentation-scope/ (the most common choice is the name and
// version of the instrumentation library), https://opentelemetry.io/docs/specs/semconv/http/http-spans/ (an HTTP client span has kind
// CLIENT and, with no route template to use, is named by the request method, such as GET),
// https://opentelemetry.io/docs/specs/semconv/database/database-spans/ (a database client span has kind CLIENT).
// Dash0 docs: https://www.dash0.com/docs/dash0/opentelemetry/semconvs/attributes/span (the scope is the span attributes
// otel.scope.name and otel.scope.version).
// Invented for this game: the service, its version, the names of the manual spans and the database, and which versions a trace uses.
import { GRADE, hex, prng } from '../../incident-lab.mjs';
import { GRADER, SIGNAL } from './kinds.mjs';

export const QUESTION = Object.freeze({ versions: 'versions' });
const PREFIX = '@opentelemetry/instrumentation-';
// The one instrumentation both twins come from: the level's step 2 is about fetch, and undici is what the global fetch goes through.
export const TWIN_SCOPE_NAME = `${PREFIX}undici`;
export const SERVER_SCOPE_NAME = `${PREFIX}http`;
export const SIDE_SCOPE_NAME = `${PREFIX}pg`;
export const MANUAL_SCOPE = Object.freeze({ name: 'cart-service', version: '3.4.0' });
// The versions the two twins can have: the published versions of @opentelemetry/instrumentation-undici from 0.10.0 to 0.35.1 (the
// latest), from `npm view @opentelemetry/instrumentation-undici versions` on 2026-11-28. Two are drawn without repeats. The other
// scopes keep one plausible version each (http 0.57.0 and pg 0.58.0 are published), so every version in a trace is different, and none
// is the service's own 3.4.0. None appears under content/ (test/auto-vs-manual-dash0.test.mjs).
export const VERSIONS = Object.freeze([
  '0.10.0', '0.10.1', '0.11.0', '0.12.0', '0.13.0', '0.13.1', '0.13.2', '0.14.0', '0.15.0', '0.16.0', '0.16.1', '0.16.2', '0.17.0', '0.18.0',
  '0.19.0', '0.20.0', '0.21.0', '0.22.0', '0.23.0', '0.24.0', '0.25.0', '0.26.0', '0.27.0', '0.28.0', '0.29.0', '0.30.0', '0.31.0', '0.32.0',
  '0.33.0', '0.34.0', '0.35.0', '0.35.1',
]);
export const SERVER_SCOPE_VERSION = '0.57.0';
export const SIDE_SCOPE_VERSION = '0.58.0';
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

// The versions as the player may type them: any order, any separator, any case, with an optional leading v (see partsOf).
/**
 * The versions in a player's value, in the order written: every three-part version with an optional leading v (v0.16.0, 0.35.1; a shorthand such as 0.16, or a fourth part as in 0.16.0.1, is not one), lower case, wherever it sits.
 * Separators, brackets, a closing full stop and other words are ignored, so "undici 0.16.0 and 0.35.1." reads as two versions. The rule is that
 * the versions are what counts: a word beside them is not an error, and a value with other than two distinct versions is not an answer.
 */
const partsOf = (value) => (String(value ?? '').match(/(?<![\w.])v?\d+\.\d+\.\d+(?!\d|\.\d)/gi) ?? []).map((t) => t.toLowerCase().replace(/^v/, ''));
/** The canonical key of a value: the sorted pair joined by a comma, whatever parts there are, when it is not a pair. */
const canon = (value) => [...new Set(partsOf(value))].sort().join(',');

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
    const [twinA, twinB] = [draw(), draw()];
    const traceId = hex(rnd.bytes(16));
    const [rootId, validateId, discountId, firstId, secondId, queryId] = Array.from({ length: 6 }, () => hex(rnd.bytes(8)));
    const span = (spanId, parentSpanId, name, kind, from, to) => ({ traceId, spanId, ...(parentSpanId ? { parentSpanId } : {}), name, kind, startMs: t0 + from, endMs: t0 + to });
    const batch = (scope, drafts) => ({ signal: SIGNAL.traces, resource: RESOURCE, scope, drafts });
    return {
      batches: [
        batch({ name: SERVER_SCOPE_NAME, version: SERVER_SCOPE_VERSION }, [span(rootId, null, 'POST /cart/checkout', 'server', 0, 90)]),
        batch(MANUAL_SCOPE, [span(validateId, rootId, 'cart.validate', 'internal', 4, 14), span(discountId, rootId, 'applyLoyaltyDiscount', 'internal', 16, 26)]),
        batch({ name: TWIN_SCOPE_NAME, version: twinA }, [span(firstId, rootId, 'GET', 'client', 30, 70)]),
        batch({ name: TWIN_SCOPE_NAME, version: twinB }, [span(secondId, rootId, 'GET', 'client', 30, 70)]),
        batch({ name: SIDE_SCOPE_NAME, version: SIDE_SCOPE_VERSION }, [span(queryId, rootId, 'pg.query:SELECT carts', 'client', 72, 86)]),
      ],
      answers: { [QUESTION.versions]: canon(`${twinA},${twinB}`) },
    };
  },
  // Exactly two different versions, in either order: equal to the answer's pair is a pass, any other pair a fail. Anything else (empty,
  // no version, one, three, or the same one twice) is inconclusive: free, like an unreadable answer.
  grade(question, value, { answers }) {
    if (question !== QUESTION.versions || typeof value !== 'string' || typeof answers?.[question] !== 'string') return GRADE.inconclusive;
    const parts = partsOf(value);
    if (parts.length !== 2 || parts[0] === parts[1]) return GRADE.inconclusive;
    return canon(value) === answers[question] ? GRADE.pass : GRADE.fail;
  },
  // The charge key: the sorted pair, so the same wrong pair in the other order is one key.
  normalise: (question, value) => canon(value),
});
