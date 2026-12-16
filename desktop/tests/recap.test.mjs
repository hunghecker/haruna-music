import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents:
      'export * from "./src/services/recapStory"; export * from "./src/services/recap"; export * from "./src/services/storage";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  define: { 'import.meta.env.MODE': JSON.stringify('desktop') },
});

function createLibrary(data = {}) {
  const localStorage = Object.assign(
    Object.create({
      getItem(key) {
        return this[key] ?? null;
      },
      setItem(key, value) {
        this[key] = value;
      },
    }),
    data,
  );
  const module = { exports: {} };
  vm.runInNewContext(bundle.outputFiles[0].text, { module, localStorage });
  return module.exports;
}

const a = { id: 'a', title: 'A', artist: 'One feat. Two', thumbnail: '', album: 'Alpha', albumId: 'alpha' };
const b = { id: 'b', title: 'B', artist: 'One', thumbnail: '', album: 'Alpha', albumId: 'alpha' };
const month = (n) => new Date(2026, n - 1, 10);

test('recap groups tracks across months, counts a play only once and ranks by listening time', () => {
  const { recordRecapListening: add, getYearRecap } = createLibrary();
  add(a, 600, true, month(1));
  add(a, 610, false, month(1));
  add(a, 1300, true, month(2));
  add(b, 2200, true, month(3));
  add(b, 199, true, month(5));
  add(a, 180, true, month(13));
  const r = getYearRecap(2026);
  assert.equal(r.seconds, 4909);
  assert.equal(r.plays, 4);
  assert.equal(r.songs.length, 2);
  assert.equal(r.songs[0].id, 'a');
  assert.equal(r.songs[0].seconds, 2510);
  assert.equal(r.songs[0].plays, 2);
  assert.equal(r.artists[0].title, 'One');
  assert.equal(r.artists[0].seconds, 4909);
  assert.equal(r.artists[1].seconds, 2510);
  assert.equal(r.albums.length, 1);
  assert.equal(r.albums[0].lead.id, 'a');
  assert.equal(r.albums[0].seconds, r.seconds);
  assert.equal(r.streak.length, 3);
  assert.equal(r.streak.start, 0);
  assert.equal(r.monthLeaders[2].id, 'b');
  assert.equal(r.monthLeaders[3], null);
  assert.equal(r.peakMonth, 2);
  assert.equal(r.encore.track.id, 'a');
  assert.equal(getYearRecap(2027).seconds, 180);
});

test('encore considers distinct months, even non-consecutive ones, and hides for a single month', () => {
  const { recordRecapListening: add, getYearRecap } = createLibrary();
  add(a, 2400, true, month(1));
  add(a, 2400, true, month(1));
  assert.equal(getYearRecap(2026).encore, undefined);
  add(b, 5, true, month(3));
  add(b, 10, true, month(12));
  const r = getYearRecap(2026);
  assert.equal(r.encore.track.id, 'b');
  assert.deepEqual([...r.encore.months], [2, 11]);
  assert.equal(r.streak, undefined);
  assert.equal(r.songs[0].id, 'a');
});

test('library backup preserves new listening, merges tracks and stays idempotent when imported twice', () => {
  const source = createLibrary();
  source.recordRecapListening(a, 51, true, month(1));
  source.recordRecapListening(b, 75, true, month(2));
  const backup = source.exportLibraryBackup();
  const target = createLibrary();
  target.recordRecapListening(a, 80, true, month(1));
  target.recordRecapListening(b, 25, true, month(1));
  assert.ok(target.importLibraryBackup(backup));
  assert.ok(target.importLibraryBackup(backup));
  assert.ok(target.importLibraryBackup('{"app":"Haruna","playlists":[]}'));
  const r = target.getYearRecap(2026);
  assert.equal(r.seconds, 180);
  assert.equal(r.plays, 3);
  assert.equal(r.songs[0].id, 'b');
  assert.equal(r.songs[0].seconds, 100);
});

test('old local tracks remain playable and malformed entries cannot break the recap or playlist', () => {
  const entry = { ...a, id: 'local_1', seconds: 15, plays: 1 };
  const lib = createLibrary({
    'haruna_recap_month_2025-1': JSON.stringify({ local_1: entry, bad: { ...entry, album: {} }, empty: null }),
    'haruna_recap_month_2025-2': '{',
    'haruna_recap_month_2020-13': '{}',
  });
  lib.restoreRecap({ haruna_recap_month_bad: [entry], 'haruna_recap_month_2025-7': [{ ...entry, seconds: -1 }] });
  const r = lib.getYearRecap(2025);
  assert.equal(r.songs.length, 1);
  assert.equal(r.seconds, 15);
  assert.equal(r.songs[0].isLocal, true);
  const track = lib.recapSong(r.songs[0]);
  assert.equal('seconds' in track, false);
  assert.equal('plays' in track, false);
  assert.equal(track.isLocal, true);
  const years = lib.getRecapYears(new Date(2026, 0, 3));
  assert.equal(years.defaultYear, 2025);
  assert.deepEqual([...years.years], [2026, 2025]);
  assert.equal(lib.getYearRecap(2026).seconds, 0);
});

test('story adapts from no listening to a single month and to a complete year', () => {
  const { recordRecapListening: add, getYearRecap, getStory } = createLibrary();
  const story = () => getStory(getYearRecap(2026), [a]);
  assert.deepEqual([...story().pages], ['intro']);
  add(a, 100, true, month(1));
  assert.equal(story().profile, null);
  assert.equal(story().quiz, false);
  add(b, 50, true, month(1));
  add({ ...a, id: 'sc:555', title: 'Cloud' }, 80, true, month(1));
  add({ ...b, id: 'local_1', isLocal: true }, 10, true, month(1));
  assert.equal(story().film.length, 1);
  assert.ok(!story().pages.includes('film'));
  assert.ok(story().pages.length >= 12);
  add(a, 20, true, month(3));
  const r = story();
  assert.equal(r.pages.length, 18);
  assert.equal(r.options.length, 3);
  assert.equal(new Set(r.options.map((s) => s.id)).size, 3);
  assert.equal(r.hearts[0].id, 'a');
  assert.equal(r.bside.length, 2);
  assert.equal(r.collabs.length, 2);
  assert.equal(r.artistCount, 4);
  assert.equal(r.film[1].month, 2);
  assert.deepEqual(
    Array.from(r.mix, ([name, seconds]) => name + ' ' + seconds),
    ['Haruna 170', 'SoundCloud 80', 'Trên máy 10'],
  );
});

test('story handles ties, counts repeat plays separately and avoids a misleading quiz', () => {
  const { recordRecapListening: add, getYearRecap, getStory, percent } = createLibrary();
  const artist = { id: 'c', title: 'C', artist: 'Three', thumbnail: '' };
  add(a, 120, true, month(1));
  add(b, 120, true, month(1));
  for (let i = 0; i < 4; i++) add(artist, 15, true, month(1));
  let recap = getYearRecap(2026);
  assert.equal(getStory(recap, []).quiz, false);
  add(b, 10, false, month(1));
  recap = getYearRecap(2026);
  const story = getStory(recap, []);
  assert.equal(story.quiz, true);
  assert.equal(recap.songs[0].id, 'b');
  assert.equal(story.repeat.id, 'c');
  assert.equal(story.repeat.plays, 4);
  assert.equal(story.profile.name, 'Một bài là đủ');
  assert.equal(percent(999, 1000), '>99%');
  assert.equal(percent(1, 1000), '<1%');
  assert.equal(percent(1, 1), '100%');
});
