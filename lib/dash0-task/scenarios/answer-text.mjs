// How a seeded task reads a typed name (#509): one rule for every scenario whose answer is a name from a pool. SERVER ONLY (it sits in
// lib/dash0-task/scenarios/, which test/dash0-task-server-only.test.mjs keeps out of the browser).
// The rule: lower-case the value and strip zero-width characters; find the name-shaped tokens in it, lower-case letters and digits joined by
// `-`, `_` or `.` (so quotes, back-ticks, curly quotes, commas and a closing full stop are not part of a token); a token is a CANDIDATE
// only if the scenario knows it, a name it sent, so `service.name` in `service.name=maple-cart` is not one, nor is `it` or `is`. EXACTLY ONE distinct
// candidate is read: the caller grades it, pass or fail. None ("not sure", empty, a name nobody sent) or several ("a and b") is no answer:
// the caller says inconclusive, free. So `"maple-cart".`, `service.name=maple-cart` and `it is maple-cart` all read as maple-cart.
const ZERO_WIDTH = /[​-‍⁠﻿]/g;
// A token is not the middle of a longer run: `--x` or `x--y` is no token (a stray `-` or `_` next to it), while `x.` and `"x",` are.
const TOKEN = /(?<![a-z0-9_-])[a-z0-9]+(?:[-_.][a-z0-9]+)*(?![a-z0-9_-])/g;

/** The single known name `value` names, or '' when it names none or more than one. `known` is the scenario's names, lower case. */
export function readName(value, known) {
  if (typeof value !== 'string') return '';
  const text = value.replace(ZERO_WIDTH, '').toLowerCase();
  const found = new Set((text.match(TOKEN) ?? []).filter((t) => known.includes(t)));
  return found.size === 1 ? [...found][0] : '';
}
