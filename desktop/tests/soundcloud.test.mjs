import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/services/soundcloudCatalog.ts'],
  platform: 'node', format: 'esm', bundle: true, write: false,
});
const { createSoundCloud, soundCloudId, validAudioUrl } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);

const signal = new AbortController().signal;
const ok = data => ({ status: 200, text: JSON.stringify(data) });
const home = ok({ hydratable: 'apiClient', data: { id: 'a'.repeat(32) } });
const hls = { url: 'https://api-v2.soundcloud.com/media/123/hls', format: { protocol: 'hls', mime_type: 'audio/mp4' } };
const track = {
  id: 123, title: 'Song', user: { username: 'Name' }, policy: 'ALLOW', streamable: true,
  duration: 175900, permalink_url: 'https://soundcloud.com/name/song', track_authorization: 'temporary',
  media: { transcodings: [hls] },
};

test('SoundCloud search keeps unique playable tracks without persisting playback tokens', async () => {
  const client = createSoundCloud(async (url, passed) => {
    assert.equal(passed, signal);
    if (url === 'https://soundcloud.com/') return home;
    const request = new URL(url);
    assert.equal(request.pathname, '/search/tracks');
    assert.equal(request.searchParams.get('q'), 'Nhạc & Chill');
    return ok({ collection: [
      track, track, { ...track, id: 124, policy: 'SNIP' }, { ...track, id: 125, streamable: false },
      { ...track, id: 126, media: { transcodings: [{ ...hls, snipped: true }] } },
      { ...track, id: 127, media: { transcodings: [{ ...hls, url: 'https://example.org/media' }] } },
    ] });
  });
  const songs = await client.search(' Nhạc & Chill ', signal);
  assert.deepEqual(songs.map(s => s.id), ['sc:123']);
  assert.equal(soundCloudId(songs[0].id), '123');
  assert.equal(soundCloudId('3KakOqfMKbk'), undefined);
  assert.equal(songs[0].durationText, '2:56');
  assert.equal(songs[0].soundCloudUrl, track.permalink_url);
  assert.doesNotMatch(JSON.stringify(songs), /temporary|transcodings|client_id/);
});

test('SoundCloud refreshes an expired client and falls back to HLS if progressive audio fails', async () => {
  let homes = 0;
  const paths = [];
  const audio = 'https://media.sndcdn.com/audio.m3u8';
  const client = createSoundCloud(async url => {
    if (url === 'https://soundcloud.com/') { homes++; return home; }
    const u = new URL(url);
    paths.push(u.pathname);
    if (homes === 1) return { status: 401, text: '' };
    if (u.pathname === '/tracks/123') return ok({ ...track, media: { transcodings: [
      hls, { url: 'https://api-v2.soundcloud.com/media/123/mp3', format: { protocol: 'progressive', mime_type: 'audio/mpeg' } },
    ] } });
    assert.equal(u.searchParams.get('track_authorization'), 'temporary');
    return u.pathname.endsWith('/mp3') ? { status: 404, text: '' } : ok({ url: audio });
  });
  assert.deepEqual(await client.stream('123', signal), { url: audio, hls: true });
  assert.equal(homes, 2);
  assert.deepEqual(paths, ['/tracks/123', '/tracks/123', '/media/123/mp3', '/media/123/hls']);
});

test('SoundCloud rejects invalid IDs, mismatched tracks and unrelated CDN links', async () => {
  const client = createSoundCloud(async url => url === 'https://soundcloud.com/' ? home :
    url.includes('/tracks/') ? ok(track) : ok({ url: 'https://a.sndcdn.com.example.org/abc' }));
  await assert.rejects(client.stream('../foo', signal), /Invalid SoundCloud id/);
  await assert.rejects(client.stream('124', signal), /Different SoundCloud track/);
  await assert.rejects(client.stream('123', signal), /No playable/);
  assert.equal(validAudioUrl('http://media.sndcdn.com/abc'), false);
  assert.equal(validAudioUrl('https://other.example@media.sndcdn.com/abc'), false);
});
