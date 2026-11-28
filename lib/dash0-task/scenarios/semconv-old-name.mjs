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
// Every service names its spans the same way, `{method} {route}` (the stable rule), so that only the attributes tell the services apart.
// The old-only and dup services are Node.js, Python or Go, picked as languages with an OpenTelemetry HTTP instrumentation that offered the opt-in (not checked per release; the default keeps the old
// names: "The default behavior (in the absence of one of these values) is to continue emitting whatever version of the old HTTP and
// networking conventions the instrumentation was emitting previously", the migration page); the stable services can be any language,
// the .NET and Java ones included. No page read for this game says which release of which SDK defaults to the old names, so no claim
// rests on `telemetry.sdk.version`, which is an invented number of the SDK core, not of the HTTP instrumentation. It is still sent, with
// a modest 1.x for each language, because a batch resource can only override the game's defaults, not remove one: leaving it out would
// show the game's own `0.1.0` next to a nodejs service.
// Everything else, the service names, versions, routes and times, is invented for this game.
import { GRADE, hex, prng } from '../../incident-lab.mjs';
import { readName } from './answer-text.mjs';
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
// What the other four send: two dup and two stable, shuffled into the order of the batches with the old one.
const STYLES = Object.freeze([STYLE.old, STYLE.dup, STYLE.dup, STYLE.stable, STYLE.stable]);
const SDK_VERSION = Object.freeze({ nodejs: '1.30.1', python: '1.29.0', go: '1.33.0', java: '1.44.1', dotnet: '1.11.2' });
const OLD_ERA_LANGUAGES = Object.freeze(['nodejs', 'python', 'go']);
const ANY_LANGUAGES = Object.freeze([...OLD_ERA_LANGUAGES, 'java', 'dotnet']);
const ROUTES = Object.freeze([
  { method: 'GET', route: '/items/{id}', path: '/items/4821', status: 200, port: 8443 },
  { method: 'POST', route: '/orders', path: '/orders?dry_run=false', status: 201, port: 8443 },
]);

const resourceOf = (service, language, version) => ({
  'service.name': service,
  'service.version': version,
  'telemetry.sdk.name': 'opentelemetry',
  'telemetry.sdk.language': language,
  'telemetry.sdk.version': SDK_VERSION[language],
});

// The attributes one server span carries in an era: old names, stable names, or both (`http/dup`).
function attributesOf(style, { method, route, path, status, port }) {
  const [urlPath, query] = path.split('?');
  const old = { 'http.method': method, 'http.status_code': status, 'http.target': path, 'http.scheme': 'https', 'net.host.port': port };
  const stable = { 'http.request.method': method, 'http.response.status_code': status, 'url.path': urlPath, ...(query ? { 'url.query': query } : {}), 'url.scheme': 'https', 'server.port': port };
  return { ...(style === STYLE.stable ? {} : old), ...(style === STYLE.old ? {} : stable), 'http.route': route };
}

export default Object.freeze({
  grader: GRADER.seeded,
  questions: QUESTION,
  // The link carries the attempt filter so the player sees only this try.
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
      const languages = STYLES[i] === STYLE.stable ? ANY_LANGUAGES : OLD_ERA_LANGUAGES;
      const language = languages[rnd.int(0, languages.length - 1)];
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
      return { signal: SIGNAL.traces, resource: resourceOf(names[i], language, version), drafts };
    });
    return { batches, answers: { [QUESTION.service]: answer } };
  },
  // The typed value is read by answer-text.mjs: exactly one service name in it is graded (pass or fail, any case, quotes, a full stop and a
  // `service.name=` prefix ignored); none or several is inconclusive and free.
  grade(question, value, { answers }) {
    const v = readName(value, SERVICES);
    if (v === '' || typeof answers?.[question] !== 'string') return GRADE.inconclusive;
    return v === answers[question].toLowerCase() ? GRADE.pass : GRADE.fail;
  },
  normalise: (question, value) => readName(value, SERVICES),
});
