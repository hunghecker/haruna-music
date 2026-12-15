import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

async function load(source) {
  const { outputFiles } = await build({ entryPoints: ['src/services/' + source + '.ts'], platform: 'node',
    format: 'esm', bundle: true, write: false });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
}
const { latestRelease, newerRelease, releaseUrl } = await load('updates');
const { thumbnailSources } = await load('artwork');

test('compare stable releases numerically and never prompt for same or older versions', () => {
  for (const tag of ['v1.3.10','1.4.0','v2.0.0']) assert.ok(newerRelease('1.3.4', tag));
  for (const tag of ['v1.3.4','1.2.10','v1.4.0-beta','bad','v2.0.0/evil']) assert.ok(!newerRelease('1.3.4', tag));
});
test('only official stable tags with a fixed Haruna download origin are accepted', async t => {
  let data = { tag_name: 'v1.3.5', html_url: 'https://example.org/' };
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  assert.equal(releaseUrl(await latestRelease()), 'https://github.com/hunghecker/haruna-music/releases/tag/v1.3.5');
  data.prerelease = true;
  await assert.rejects(latestRelease());
  data = { draft: true, tag_name: 'v1.3.6' };
  await assert.rejects(latestRelease());
});
test('reduce large album thumbnails without changing full artwork or unrelated URLs', () => {
  const cover = 'https://i1.sndcdn.com/song-t500x500.jpg';
  assert.deepEqual(thumbnailSources(cover,48), ['https://i1.sndcdn.com/song-large.jpg',cover]);
  assert.deepEqual(thumbnailSources(cover,320),[cover]);
  const album = 'https://lh3.googleusercontent.com/song=w544-h544-l90';
  assert.deepEqual(thumbnailSources(album,48),[album.replace('544-h544','100-h100'),album]);
  for(const url of ['blob:x','https://a.example/song-t500x500.jpg','https://a.ggpht.com/song=w640-h360'])
    assert.deepEqual(thumbnailSources(url,48),[url]);
});
