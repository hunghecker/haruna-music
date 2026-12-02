import type { Song } from '../types/music';

type RecapTrack = Pick<Song, 'id' | 'title' | 'artist' | 'album' | 'albumId' | 'thumbnail'> & {
  seconds: number;
  plays: number;
};

const prefix = 'haruna_recap_month_';
const monthKey = (year: number, month: number) => `${prefix}${year}-${month + 1}`;

function readMonth(key: string): RecapTrack[] {
  try {
    return Object.values(JSON.parse(localStorage.getItem(key) || '{}'));
  } catch {
    return [];
  }
}

export function recordRecapListening(song: Song, seconds: number, newPlay: boolean, date = new Date()) {
  const key = monthKey(date.getFullYear(), date.getMonth());
  try {
    const tracks = new Map(readMonth(key).map(track => [track.id, track]));
    const { id, title, artist, album, albumId, thumbnail } = song;
    const previous = tracks.get(id);
    tracks.set(id, { id, title, artist, album, albumId, thumbnail,
      seconds: (previous?.seconds ?? 0) + seconds, plays: (previous?.plays ?? 0) + Number(newPlay) });
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(tracks)));
  } catch {
    // Playback remains available when the browser disallows storage.
  }
}

export function getRecapYears(now = new Date()) {
  const year = now.getFullYear();
  const defaultYear = now.getMonth() === 0 && now.getDate() <= 6 ? year - 1 : year;
  const years = new Set([defaultYear, year]);
  for (const key of Object.keys(localStorage)) {
    const match = /^haruna_recap_month_(\d{4})-\d{1,2}$/.exec(key);
    if (match) years.add(Number(match[1]));
  }
  return { defaultYear, years: [...years].sort((a, b) => b - a) };
}

export function getYearRecap(year: number) {
  type RankedItem = { title: string; thumbnail: string; seconds: number; plays: number };
  const songs = new Map<string, RecapTrack>();
  const artists = new Map<string, RankedItem>();
  const albums = new Map<string, RankedItem>();
  const rank = <T extends RankedItem>(items: Map<string, T>) => [...items.values()]
    .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays);
  const add = (items: Map<string, RankedItem>, key: string, title: string, track: RecapTrack) => {
    const previous = items.get(key);
    items.set(key, { title, thumbnail: previous?.thumbnail || track.thumbnail,
      seconds: (previous?.seconds ?? 0) + track.seconds, plays: (previous?.plays ?? 0) + track.plays });
  };
  let seconds = 0;
  let plays = 0;
  let run: { title: string; start: number; length: number } | undefined;
  let streak: typeof run;
  const months = Array.from({ length: 12 }, (_, month) => {
    let monthSeconds = 0;
    const monthArtists = new Map<string, RankedItem>();
    for (const track of readMonth(monthKey(year, month))) {
      const previous = songs.get(track.id);
      songs.set(track.id, { ...track, seconds: (previous?.seconds ?? 0) + track.seconds,
        plays: (previous?.plays ?? 0) + track.plays });
      const names = new Map(track.artist.split(/\s+(?:feat\.?|ft\.?|x)\s+|[,;&]/i).map(name => [name.trim().toLocaleLowerCase(), name.trim()]));
      for (const [key, name] of names) {
        if (!name) continue;
        add(artists, key, name, track);
        add(monthArtists, key, name, track);
      }
      if (track.album) add(albums, track.albumId || `${track.artist}:${track.album}`, track.album, track);
      monthSeconds += track.seconds;
      plays += track.plays;
    }
    const leader = rank(monthArtists)[0];
    if (leader && leader.seconds >= 20 * 60) {
      run = { title: leader.title, start: run?.title === leader.title ? run.start : month,
        length: run?.title === leader.title ? run.length + 1 : 1 };
      if (run.length >= 2 && run.length >= (streak?.length ?? 0)) streak = run;
    } else {
      run = undefined;
    }
    seconds += monthSeconds;
    return monthSeconds;
  });
  return { seconds, plays, months, songs: rank(songs), artists: rank(artists), albums: rank(albums), streak };
}
