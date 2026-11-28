// lib/dash0-task/tasks.mjs is the browser-safe list of tasks (id, grader, question ids, never an answer); the server's own
// definitions are lib/dash0-task/scenarios/ through lib/dash0-task/scenario.mjs (#514, #509 P9.0). The two must agree, or a level
// could name a task the server refuses. scenario.mjs is server only (a level, play, widget or main may not import it), but a test may.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TASKS, taskOf } from '../lib/dash0-task/tasks.mjs';

test('TASKS holds only ids, graders and question ids (no seed, no key, no answer value)', () => {
  assert.ok(Object.keys(TASKS).length >= 2);
  for (const [id, t] of Object.entries(TASKS)) {
    assert.deepEqual(Object.keys(t).filter((k) => !['grader', 'answers', 'send', 'filterHint'].includes(k)), [], id);
    assert.ok(['seeded', 'readback'].includes(t.grader), id);
    if (t.grader === 'readback') assert.equal(t.answers, undefined, `${id}: a readback task asks nothing`);
    else assert.ok(t.answers.every((a) => /^[A-Za-z]{1,40}$/.test(a)), id);
  }
  assert.equal(taskOf('constructor'), null);
  assert.equal(taskOf('nope'), null);
});

test('TASKS agrees with the server task definitions', async () => {
  const server = await import('../lib/dash0-task/scenario.mjs');
  assert.deepEqual(Object.keys(TASKS).sort(), Object.keys(server.TASKS).sort(), 'the same task ids');
  for (const id of Object.keys(TASKS)) {
    assert.equal(TASKS[id].grader, server.TASKS[id].grader, `${id}: the same grader`);
    const built = server.buildScenario(id, { seed: 1, t0: 0, tag: 'abcdefgh23', attemptId: 'a1b2c3d4e5f60718' });
    if (TASKS[id].grader === 'readback') assert.equal(built.answers, null, `${id}: no answers`);
    else assert.deepEqual([...TASKS[id].answers].sort(), Object.keys(built.answers).sort(), `${id}: the same question ids`);
  }
});

test('only a readback task has `send`, and a send task is readback; its-us-find asks for the attempt filter', () => {
  for (const [id, t] of Object.entries(TASKS)) {
    if (t.send !== undefined) assert.equal(t.grader, 'readback', `${id}: only a readback task may send`);
  }
  assert.equal(TASKS['connect-test-span'].send, 'test-span');
  assert.equal(TASKS['its-us-find'].send, undefined);
  assert.equal(TASKS['its-us-find'].filterHint, 'game.attempt.id');
  assert.equal(TASKS['connect-test-span'].filterHint, undefined);
});
