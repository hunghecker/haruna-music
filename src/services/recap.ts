import type { Song } from '../types/music';

export type RecapTrack = Song & {
  seconds: number;
  plays: number;
};

export function recapSong(track: Song): Song {
  const { id, title, artist, album, albumId, thumbnail, duration, isLocal, soundCloudUrl, artistId } = track;
  return { id, title, artist, album, albumId, thumbnail, duration, isLocal, soundCloudUrl, artistId };
}

const prefix = 'haruna_recap_month_';
const monthKey = (year: number, month: number) => `${prefix}${year}-${month + 1}`;

const monthPattern = /^haruna_recap_month_(\d{4})-(?:[1-9]|1[0-2])$/;

function validTracks(raw: unknown): RecapTrack[] {
  if (!raw || typeof raw !== 'object') return [];
  return Object.values(raw).filter(
    (t) =>
      t &&
      typeof t.id === 'string' &&
      t.id &&
      typeof t.title === 'string' &&
      typeof t.artist === 'string' &&
      typeof t.thumbnail === 'string' &&
      (t.album == null || typeof t.album === 'string') &&
      (t.albumId == null || typeof t.albumId === 'string') &&
      (t.duration == null || Number.isFinite(t.duration)) &&
      (t.isLocal == null || typeof t.isLocal === 'boolean') &&
      (t.soundCloudUrl == null || typeof t.soundCloudUrl === 'string') &&
      (t.artistId == null || typeof t.artistId === 'string') &&
      Number.isSafeInteger(t.seconds) &&
      t.seconds > 0 &&
      Number.isSafeInteger(t.plays) &&
      t.plays >= 0,
  );
}

function recapKeys() {
  try {
    return Object.keys(localStorage).filter((k) => monthPattern.test(k));
  } catch {
    return [];
  }
}

export function exportRecap() {
  return Object.fromEntries(recapKeys().map((key) => [key, readMonth(key)]));
}

// A second import of the same backup must not double listening time.
export function restoreRecap(data: unknown) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    if (!monthPattern.test(key)) continue;
    const entries = validTracks(value);
    if (!entries.length) continue;
    const tracks = new Map(readMonth(key).map((t) => [t.id, t]));
    for (const entry of entries) {
      const old = tracks.get(entry.id);
      if (!old || entry.seconds > old.seconds || (entry.seconds === old.seconds && entry.plays > old.plays))
        tracks.set(entry.id, { ...recapSong(entry), plays: entry.plays, seconds: entry.seconds });
    }
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(tracks)));
  }
}

function readMonth(key: string): RecapTrack[] {
  try {
    return validTracks(JSON.parse(localStorage.getItem(key) || '{}'));
  } catch {
    return [];
  }
}

export function recordRecapListening(song: Song, seconds: number, newPlay: boolean, date = new Date()) {
  if (!Number.isSafeInteger(seconds) || seconds <= 0) return;
  const key = monthKey(date.getFullYear(), date.getMonth());
  try {
    const tracks = new Map(readMonth(key).map((track) => [track.id, track]));
    const { id } = song;
    const previous = tracks.get(id);
    tracks.set(id, {
      ...recapSong(song),
      seconds: (previous?.seconds ?? 0) + seconds,
      plays: (previous?.plays ?? 0) + Number(newPlay),
    });
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(tracks)));
  } catch {
    // Playback remains available when the browser disallows storage.
  }
}

export function getRecapYears(now = new Date()) {
  const year = now.getFullYear();
  const defaultYear = now.getMonth() === 0 && now.getDate() <= 6 ? year - 1 : year;
  const years = new Set([defaultYear, year]);
  for (const key of recapKeys()) years.add(Number(key.slice(prefix.length, prefix.length + 4)));
  return { defaultYear, years: [...years].sort((a, b) => b - a) };
}

export function artistNames(artist: string) {
  return new Map(
    artist.split(/\s+(?:feat\.?|ft\.?|x)\s+|[,;&]/i).map((name) => [name.trim().toLocaleLowerCase(), name.trim()]),
  );
}

export type Recap = ReturnType<typeof getYearRecap>;
export function getYearRecap(year: number) {
  type RankedItem = Pick<RecapTrack, 'title' | 'thumbnail' | 'seconds' | 'plays'> & { lead: RecapTrack };
  const songs = new Map<string, RecapTrack>();
  const activeMonths = new Map<string, number[]>();
  const artists = new Map<string, RankedItem>();
  const albums = new Map<string, RankedItem>();
  const rank = <T extends Pick<RankedItem, 'seconds' | 'plays'>>(items: Map<string, T>) =>
    [...items.values()].sort((a, b) => b.seconds - a.seconds || b.plays - a.plays);
  const add = (items: Map<string, RankedItem>, key: string, title: string, track: RecapTrack) => {
    const previous = items.get(key);
    const lead = previous && previous.lead.seconds >= track.seconds ? previous.lead : track;
    items.set(key, {
      title,
      lead,
      thumbnail: lead.thumbnail || previous?.thumbnail || track.thumbnail,
      seconds: (previous?.seconds ?? 0) + track.seconds,
      plays: (previous?.plays ?? 0) + track.plays,
    });
  };
  let seconds = 0;
  let plays = 0;
  let run: { title: string; start: number; length: number } | undefined;
  let streak: typeof run;
  const monthLeaders: Array<RecapTrack | null> = [];
  const months = Array.from({ length: 12 }, (_, month) => {
    let monthSeconds = 0;
    const monthArtists = new Map<string, RankedItem>();
    const tracks = readMonth(monthKey(year, month));
    monthLeaders.push(
      tracks.reduce<RecapTrack | null>((best, t) => (!best || t.seconds > best.seconds ? t : best), null),
    );
    for (const track of tracks) {
      const previous = songs.get(track.id);
      const heard = activeMonths.get(track.id) ?? [];
      if (!heard.includes(month)) heard.push(month);
      activeMonths.set(track.id, heard);
      songs.set(track.id, {
        ...track,
        isLocal: track.isLocal ?? /^local[_-]/.test(track.id),
        seconds: (previous?.seconds ?? 0) + track.seconds,
        plays: (previous?.plays ?? 0) + track.plays,
      });
      const names = artistNames(track.artist);
      for (const [key, name] of names) {
        if (!name) continue;
        add(monthArtists, key, name, track);
      }

      monthSeconds += track.seconds;
      plays += track.plays;
    }
    const leader = rank(monthArtists)[0];
    if (leader && leader.seconds >= 20 * 60) {
      run =
        run && run.title.toLocaleLowerCase() === leader.title.toLocaleLowerCase()
          ? { ...run, length: run.length + 1 }
          : { title: leader.title, start: month, length: 1 };
      if (run.length >= 2 && run.length >= (streak?.length ?? 0)) streak = run;
    } else {
      run = undefined;
    }
    seconds += monthSeconds;
    return monthSeconds;
  });
  for (const track of songs.values()) {
    for (const [key, name] of artistNames(track.artist)) if (name) add(artists, key, name, track);
    if (track.album) add(albums, track.albumId || track.artist + ':' + track.album, track.album, track);
  }
  const rankedSongs = rank(songs);
  // Songs with the same number of active months keep their listening-time order.
  let encore: { track: RecapTrack; months: number[] } | undefined;
  for (const track of rankedSongs) {
    const heard = activeMonths.get(track.id)!;
    if (heard.length > (encore?.months.length ?? 1)) encore = { track, months: heard };
  }
  return {
    year,
    seconds,
    plays,
    months,
    monthLeaders,
    encore,
    peakMonth: months.indexOf(Math.max(...months)),
    songs: rankedSongs,
    artists: rank(artists),
    albums: rank(albums),
    streak,
  };
}
