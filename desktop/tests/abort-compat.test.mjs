import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

async function fallback() {
  const result = await build({ entryPoints: ['src/services/abort.ts'], bundle: true, platform: 'node', format: 'cjs', write: false });
  const timers = [];
  const context = { exports: {}, AbortSignal: {}, AbortController, DOMException, setTimeout: fn => { timers.push(fn); } };
  context.module = { exports: context.exports };
  vm.runInNewContext(result.outputFiles[0].text, context);
  return { ...context.module.exports, timers };
}

test('old WebView cancellation propagates the first reason without static AbortSignal APIs', async () => {
  const api = await fallback();
  const first = new AbortController(), second = new AbortController();
  const signal = api.anySignal([first.signal, second.signal]);
  assert.equal(signal.aborted, false);
  second.abort('track changed');
  assert.equal(signal.aborted, true);
  assert.equal(signal.reason, 'track changed');
  first.abort('later');
  assert.equal(signal.reason, 'track changed');
  assert.throws(() => api.throwIfAborted(signal), e => e === 'track changed');
});

test('old WebView timeout and already-aborted requests work without timeout/throwIfAborted', async () => {
  const api = await fallback();
  const deadline = api.timeoutSignal(25000);
  assert.equal(deadline.aborted, false);
  api.timers[0]();
  assert.equal(deadline.reason.name, 'TimeoutError');
  const parent = new AbortController(); parent.abort();
  const signal = api.anySignal([parent.signal, deadline]);
  assert.equal(signal.reason, parent.signal.reason);
  assert.doesNotThrow(() => api.throwIfAborted(new AbortController().signal));
});
