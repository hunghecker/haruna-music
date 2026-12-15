import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const output = await build({
  entryPoints: ['src/services/soundCloudPicks.ts'], platform: 'node', format: 'esm', bundle: true, write: false,
  plugins: [{ name: 'mock-search', setup(b) {
    b.onResolve({ filter: /^\.\/soundcloud$/ }, () => ({ path: 'search', namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
      contents: 'export const searchSoundCloud = (q, signal) => signal.search(q)',
    }));
  } }],
});
const { soundCloudPicks } = await import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].contents).toString('base64'));
const track = n => ({ id: 'sc:' + n, artist: 'Artist ' + n });
const tracks = Array.from({ length: 20 }, (_, n) => track(n + 1));

test('SoundCloud picks use liked SoundCloud artists first and avoid recent, repeated and previously shown tracks', async () => {
  const queries = [];
  const history = [{ id: 'abcdefghijk', artist: 'Other' }, track(1)];
  const picks = await soundCloudPicks(history, [track(2)], tracks.slice(1, 9), 1, {
    search(q) { queries.push(q); return [track(10), ...tracks, history[0]]; },
  });
  assert.deepEqual(queries, ['Artist 2']);
  assert.deepEqual(picks.map(s => s.id), tracks.slice(9, 17).map(s => s.id));
});

test('SoundCloud picks work for new listeners without searching local file metadata', async () => {
  const local = { ...track(3), isLocal: true, artist: 'Private' };
  const queries = [];
  const signal = { search(q) { queries.push(q); return tracks; } };
  assert.equal((await soundCloudPicks([], [], [], 0, signal)).length, 8);
  await soundCloudPicks([local], [], [], 1, signal);
  assert.deepEqual(queries, ['V-pop', 'nhạc chill Việt']);
});

test('SoundCloud falls back to a topic when a known artist has few results, and skips it after cancellation', async () => {
  const seed = { id: 'abcdefghijk', artist: 'Terror Jr - Topic' };
  const queries = [];
  const signal = { search(q) { queries.push(q); return q === 'Terror Jr' ? [track(11)] : tracks; } };
  const result = await soundCloudPicks([seed], [], [], 0, signal);
  assert.deepEqual(queries, ['Terror Jr', 'V-pop']);
  assert.equal(result[0].id, 'sc:11');
  assert.equal(result.length, 8);
  queries.length = 0;
  await soundCloudPicks([seed], [], [], 0, { ...signal, aborted: true });
  assert.deepEqual(queries, ['Terror Jr']);
});
