import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

const track = n => ({ id: `trackid${String(n).padStart(4, '0')}`, title: `Track ${n}`, artist: 'Artist', thumbnail: '' });
const output = await build({ entryPoints: ['src/services/recommendations.ts'], bundle: true, platform: 'node', format: 'cjs', write: false });
const context = { exports: {} }; context.module = { exports: context.exports };
vm.runInNewContext(output.outputFiles[0].text, context);
const { relatedSongs, extendRelatedQueue } = context.module.exports;

test('recommendations exclude queued songs, duplicate results and non-playable IDs', () => {
  const results = relatedSongs([track(1), track(2), track(2), { ...track(3), isLocal: true }, { ...track(4), id: '' }], [track(1)]);
  assert.deepEqual(Array.from(results, song => song.id), [track(2).id]);
});

test('automatic recommendations preserve manually queued tracks and reject stale seeds', () => {
  const manual = { songs: [track(1), track(2)], index: 0 };
  assert.equal(extendRelatedQueue(manual, track(1).id, [track(3)]), manual);
  const last = { ...manual, index: 1 };
  assert.equal(extendRelatedQueue(last, track(1).id, [track(3)]), last);
});

test('at the queue end append a bounded unique batch without restarting the playing song', () => {
  const queue = { songs: [track(1)], index: 0 };
  const extended = extendRelatedQueue(queue, track(1).id, Array.from({ length: 20 }, (_, i) => track(i + 1)));
  assert.equal(extended.songs.length, 6);
  assert.equal(extended.index, 0);
  assert.equal(queue.songs.length, 1);
  const ended = extendRelatedQueue(queue, track(1).id, [track(2)], true);
  assert.equal(ended.index, 1);
});

test('clearing the queue cannot be undone by late recommendation results', () => {
  const empty = { songs: [], index: -1 };
  assert.equal(extendRelatedQueue(empty, track(1).id, [track(2)], true), empty);
});

test('changing songs cancels stale recommendation responses', async () => {
  const result = await build({ entryPoints: ['src/hooks/useRecommendations.ts'], bundle: true, platform: 'node', format: 'cjs', write: false,
    plugins: [{ name: 'hooks-and-network', setup(b) {
      b.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'mock' }));
      b.onResolve({ filter: /services\/innertube$/ }, () => ({ path: 'network', namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: args.path === 'react'
        ? 'export const useState=(value)=>[globalThis.entry??value,next=>{globalThis.entry=next}];export const useEffect=fn=>{globalThis.effect=fn};export const useCallback=fn=>fn;'
        : 'export const fetchRadioQueue=(id)=>new Promise(resolve=>globalThis.requests[id]=resolve);' }));
    } }],
  });
  const ctx = { exports: {}, requests: {}, AbortController, AbortSignal, DOMException };
  ctx.module = { exports: ctx.exports }; vm.runInNewContext(result.outputFiles[0].text, ctx);
  ctx.module.exports.useRecommendations(track(1)); const cleanup = ctx.effect();
  cleanup();
  ctx.module.exports.useRecommendations(track(2)); ctx.effect();
  ctx.requests[track(2).id]([track(3)]); await Promise.resolve();
  ctx.requests[track(1).id]([track(4)]); await Promise.resolve();
  assert.equal(ctx.entry.seedId, track(2).id);
  assert.equal(ctx.entry.songs[0].id, track(3).id);
});
