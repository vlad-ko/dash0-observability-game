// The readback task of `connect-to-dash0` (#509): the server sends nothing; the player's own test span, stamped with the
// attempt id, is what the check looks for in the traces. SERVER ONLY.
import { GRADER, SIGNAL } from './kinds.mjs';

export default Object.freeze({
  grader: GRADER.readback,
  // The link keeps the attempt filter, which lists the player's own test span.
  link: Object.freeze({ target: 'traces', filtered: true }),
  // What the player sends, so the probe knows where to look (a readback sends no batch of its own).
  readsBack: Object.freeze([SIGNAL.traces]),
  build: () => ({ batches: [], answers: null }),
});
