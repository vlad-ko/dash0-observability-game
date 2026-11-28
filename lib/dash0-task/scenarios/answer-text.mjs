// How a seeded task reads a typed name (#509): one rule for every scenario whose answer is a name from a pool. SERVER ONLY (it sits in
// lib/dash0-task/scenarios/, which test/dash0-task-server-only.test.mjs keeps out of the browser).
// The rule: lower-case the value and strip zero-width characters; find the name-shaped tokens in it, lower-case letters and digits joined by
// `-`, `_` or `.` (so quotes, back-ticks, curly quotes, commas and a closing full stop are not part of a token); a token is a CANDIDATE
// only if the scenario knows it, a name it sent, so `service.name` in `service.name=maple-cart` is not one, nor is `it` or `is`. EXACTLY ONE distinct
// candidate is read: the caller grades it, pass or fail. None ("not sure", empty, a name nobody sent) or several ("a and b") is no answer:
// the caller says inconclusive, free. So `"maple-cart".`, `service.name=maple-cart` and `it is maple-cart` all read as maple-cart.
// A scenario may also list WRONG names, each `{ test, key }` (`test` a string or a pattern for a shape such as a pod name, `key` the stable
// name the hit reads as): a token that matches one is a name the player read in the trace but that is not an answer, so the caller grades it,
// as a fail, and charges it once per kind (every pod of one decoy is one `key`). A known name beside it decides: a pod name pasted with its
// deployment reads as the deployment, so a right deployment still passes whole-pod pastes and a wrong one fails; a wrong name alone reads as
// its key; several wrong names with no known one read as the first of them in the order of the `wrong` list, not of the text.
const ZERO_WIDTH = /[​-‍⁠﻿]/g;
// A token is not the middle of a longer run: `--x` or `x--y` is no token (a stray `-` or `_` next to it), while `x.` and `"x",` are.
const TOKEN = /(?<![a-z0-9_-])[a-z0-9]+(?:[-_.][a-z0-9]+)*(?![a-z0-9_-])/g;

/** The single known name `value` names, or the `key` of the first wrong name (in list order) when it names no known one, or '' when it names none or several. `known` is lower case; `wrong` holds `{ test: string | RegExp, key }`. */
export function readName(value, known, wrong = []) {
  if (typeof value !== 'string') return '';
  const text = value.replace(ZERO_WIDTH, '').toLowerCase();
  const tokens = text.match(TOKEN) ?? [];
  const found = new Set(tokens.filter((t) => known.includes(t)));
  if (found.size > 0) return found.size === 1 ? [...found][0] : '';
  const hit = wrong.find(({ test }) => tokens.some((t) => (typeof test === 'string' ? test === t : test.test(t))));
  return hit?.key ?? '';
}
