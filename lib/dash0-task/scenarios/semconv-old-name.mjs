// The seeded task of `semantic-convention-versions` (#509 P9.3): five back-end services each send two HTTP server spans, and exactly one
// of them still sends only the old request-method attribute `http.method`: it has not taken the opt-in (the default keeps the old names), so a
// query on `http.request.method` never sees its spans. The other four send the stable name, two of them with the old one beside it
// (`OTEL_SEMCONV_STABILITY_OPT_IN=http/dup`) and two with the stable names only (`http`). The answer is the service name of the old-only
// service, drawn from a pool of
// invented names by the seed; the other four are drawn from the same pool, so no pool name is a free guess. SERVER ONLY. Drafts only:
// lib/dash0-task/scenario.mjs stamps and encodes, and gives each batch its own resource (one batch per service).
// Spec: https://opentelemetry.io/docs/specs/semconv/non-normative/http-migration/ (the old and the stable names below are the pairs it lists:
// http.method to http.request.method, http.status_code to http.response.status_code, http.target to url.path plus url.query, http.scheme to
// url.scheme, net.host.port to server.port on server spans; http.route is "No change"; `http/dup` emits both),
// https://opentelemetry.io/docs/specs/semconv/http/http-spans/ (a server span is named `{method} {route}`, kind SERVER).
// Everything else, the service names, versions, routes and times, is invented for this game.
import { GRADE, hex, prng } from '../../incident-lab.mjs';
import { GRADER, SIGNAL } from './kinds.mjs';

export const QUESTION = Object.freeze({ service: 'service' });
// How a service's instrumentation names the HTTP attributes: the default keeps the old names, `http/dup` sends both, `http` sends the stable ones.
export const STYLE = Object.freeze({ old: 'old', dup: 'dup', stable: 'stable' });
// Invented and all lower case. None of them hints at its age and none appears in content/ (test/semconv-old-name-dash0.test.mjs). The answer and the decoys are drawn without repeats, so they always differ.
export const SERVICES = Object.freeze([
  'maple-cart', 'juniper-ledger', 'cobalt-quotes', 'saffron-gateway', 'willow-search', 'ember-catalog',
  'tidewater-orders', 'granite-billing', 'lantern-profiles', 'meadow-shipping', 'quartz-inventory', 'harbor-coupons',
]);
const UINT32 = 2 ** 32;
const MAX_NAME = 100;
// What the other four send: two dup and two stable, shuffled into the order of the batches with the old one.
const STYLES = Object.freeze([STYLE.old, STYLE.dup, STYLE.dup, STYLE.stable, STYLE.stable]);
const SDKS = Object.freeze([
  { language: 'nodejs', version: '1.30.1' }, { language: 'java', version: '1.44.1' }, { language: 'python', version: '1.29.0' },
  { language: 'go', version: '1.33.0' }, { language: 'dotnet', version: '1.11.2' },
]);
const ROUTES = Object.freeze([
  { method: 'GET', route: '/items/{id}', path: '/items/4821', status: 200 },
  { method: 'POST', route: '/orders', path: '/orders?dry_run=false', status: 201 },
]);

const resourceOf = (service, sdk, version) => ({
  'service.name': service,
  'service.version': version,
  'telemetry.sdk.name': 'opentelemetry',
  'telemetry.sdk.language': sdk.language,
  'telemetry.sdk.version': sdk.version,
});

// The attributes one server span carries in an era: old names, stable names, or both (`http/dup`).
function attributesOf(style, { method, route, path, status }) {
  const [urlPath, query] = path.split('?');
  const old = { 'http.method': method, 'http.status_code': status, 'http.target': path, 'http.scheme': 'https' };
  const stable = { 'http.request.method': method, 'http.response.status_code': status, 'url.path': urlPath, ...(query ? { 'url.query': query } : {}), 'url.scheme': 'https' };
  return { ...(style === STYLE.stable ? {} : old), ...(style === STYLE.old ? {} : stable), 'http.route': route };
}

/** The one reading of a typed answer: trimmed and lower case; '' when it cannot be a service name (empty, too long, or more than one word). */
export function canonical(value) {
  if (typeof value !== 'string') return '';
  const v = value.trim().toLowerCase();
  return v.length > MAX_NAME || /\s/.test(v) ? '' : v;
}

export default Object.freeze({
  grader: GRADER.seeded,
  questions: QUESTION,
  // The step names the attribute to filter on and to group by, and the link carries the attempt filter so the player sees only this try.
  link: Object.freeze({ target: 'traces', filtered: true }),
  build({ seed, t0 }) {
    if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32) throw new TypeError('seed must be an integer in 0..2^32-1');
    const rnd = prng(seed);
    const left = [...SERVICES];
    const draw = () => left.splice(rnd.int(0, left.length - 1), 1)[0];
    const names = STYLES.map(() => draw());
    const answer = names[0]; // STYLES[0] is the old one
    const order = STYLES.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = rnd.int(0, i); [order[i], order[j]] = [order[j], order[i]]; }
    const batches = order.map((i, slot) => {
      const sdk = SDKS[rnd.int(0, SDKS.length - 1)];
      const version = `${rnd.int(1, 6)}.${rnd.int(0, 12)}.${rnd.int(0, 9)}`;
      const traceId = hex(rnd.bytes(16));
      const drafts = ROUTES.map((r, k) => ({
        traceId,
        spanId: hex(rnd.bytes(8)),
        name: `${r.method} ${r.route}`,
        kind: 'server',
        startMs: t0 + slot * 40 + k * 15,
        endMs: t0 + slot * 40 + k * 15 + rnd.int(8, 30),
        attributes: attributesOf(STYLES[i], r),
      }));
      return { signal: SIGNAL.traces, resource: resourceOf(names[i], sdk, version), drafts };
    });
    return { batches, answers: { [QUESTION.service]: answer } };
  },
  // Trimmed and case-insensitive; an empty answer, or one that cannot be a service name (more than one word, over 100 characters), is
  // inconclusive and free; any other name, a decoy included, is a fail.
  grade(question, value, { answers }) {
    const v = canonical(value);
    if (question !== QUESTION.service || v === '' || typeof answers?.[question] !== 'string') return GRADE.inconclusive;
    return v === answers[question].toLowerCase() ? GRADE.pass : GRADE.fail;
  },
  normalise: (question, value) => canonical(value),
});
