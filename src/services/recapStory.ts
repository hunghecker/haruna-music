import type { Song } from '../types/music';
import { artistNames, type Recap, type RecapTrack } from './recap';

export const chapters = {
  intro: 'Mở đầu',
  time: 'Thời gian nghe',
  film: 'Qua từng tháng',
  quiz: 'Thử trí nhớ',
  winner: 'Bài hát của năm',
  songs: 'Top bài hát',
  replay: 'Nút phát lại',
  focus: 'Nghệ sĩ của năm',
  artists: 'Top nghệ sĩ',
  collab: 'Những màn kết hợp',
  albums: 'Top album',
  mix: 'Nguồn nhạc',
  encore: 'Bài hát đồng hành',
  bside: 'Mặt B',
  hearted: 'Những bài đã thích',
  profile: 'Gu nghe của bạn',
  tape: 'Playlist của năm',
  end: 'Thẻ tổng kết',
} as const;
export type Chapter = keyof typeof chapters;

export function percent(part: number, total: number) {
  const value = (100 * part) / total;
  if (value > 0 && value < 1) return '<1%';
  if (value > 99 && part < total) return '>99%';
  return Math.round(value) + '%';
}

// These are descriptions of the local library, never comparisons with other listeners.
function listeningStyle(r: Recap, singles: number) {
  const artist = r.artists[0];
  const count = r.songs.length;
  const top = r.songs[0];
  if (count < 3) return null;
  if (top.seconds >= r.seconds * 0.4)
    return {
      name: 'Một bài là đủ',
      shape: 4,
      reason: percent(top.seconds, r.seconds) + ' thời gian nghe của bạn dành cho riêng một bài.',
    };
  if (artist && artist.seconds >= r.seconds * 0.5)
    return {
      name: 'Fan ruột',
      shape: 5,
      reason: 'Bạn dành ' + percent(artist.seconds, r.seconds) + ' thời gian nghe nhạc cho ' + artist.title + '.',
    };
  if (singles >= count * 0.6)
    return {
      name: 'Nhà thám hiểm',
      shape: 7,
      reason:
        percent(singles, count) + ' số bài trong năm chỉ được bạn bật một lần. Bạn thích thử những giai điệu mới.',
    };
  const repeats = r.songs.filter((t) => t.plays >= 3).length;
  if (repeats >= count * 0.5)
    return {
      name: 'Hệ nghe lặp',
      shape: 8,
      reason: percent(repeats, count) + ' số bài trong năm được bạn bật ít nhất ba lần.',
    };
  return {
    name: 'Người tuyển nhạc',
    shape: 6,
    reason:
      'Bạn dành ' +
      percent(top.seconds, r.seconds) +
      ' thời gian cho bài đứng đầu, phần còn lại dành cho ' +
      (count - 1).toLocaleString('vi-VN') +
      ' bài khác.',
  };
}

export function getStory(r: Recap, likes: Pick<Song, 'id'>[]) {
  const top = r.songs[0];
  const favorite = r.artists[0]?.title.toLowerCase();
  const liked = new Set(likes.map((t) => t.id));
  const sources = { Haruna: 0, SoundCloud: 0, 'Trên máy': 0 };
  const collabs: RecapTrack[] = [];
  const hearts: RecapTrack[] = [];
  const singles: RecapTrack[] = [];
  let artistCount = 0;
  let repeat: RecapTrack | undefined;
  for (const track of r.songs) {
    const names = [...artistNames(track.artist).keys()].filter(Boolean);
    if (favorite && names.includes(favorite)) artistCount++;
    if (names.length >= 2) collabs.push(track);
    if (liked.has(track.id)) hearts.push(track);
    if (track.plays === 1) singles.push(track);
    if (!repeat || track.plays > repeat.plays) repeat = track;
    sources[track.isLocal ? 'Trên máy' : /^sc:\d+$/.test(track.id) ? 'SoundCloud' : 'Haruna'] += track.seconds;
  }
  const mix = Object.entries(sources)
    .filter(([, seconds]) => seconds > 0)
    .sort((a, b) => b[1] - a[1]);
  const film = r.monthLeaders.flatMap((lead, i) => (lead ? [{ month: i, lead }] : []));
  const bside = singles.filter((t) => t !== top && !liked.has(t.id) && t.seconds >= 30);
  const profile = listeningStyle(r, singles.length);
  const options = r.songs.slice(0, 3);
  // A tied first place shouldn't be presented as having a single right answer.
  const quiz =
    options.length === 3 &&
    top.seconds > options[1].seconds &&
    new Set(options.map((t) => t.title.trim().toLowerCase() + '\0' + t.artist.trim().toLowerCase())).size === 3;
  if (quiz) {
    const position = (r.plays + r.seconds + r.year) % options.length;
    [options[position], options[0]] = [options[0], options[position]];
  }

  const show: Record<Chapter, boolean> = {
    intro: true,
    time: true,
    film: film.length >= 2,
    quiz,
    winner: r.songs.length > 1,
    songs: true,
    replay: !!repeat && repeat.plays >= 2,
    focus: !!favorite && (artistCount > 1 || r.artists.length > 1),
    artists: r.artists.length > 0,
    collab: collabs.length > 0,
    albums: r.albums.length > 0,
    mix: mix.length > 1,
    encore: !!r.encore,
    bside: bside.length > 0,
    hearted: hearts.length > 0,
    profile: !!profile,
    tape: r.songs.length >= 2,
    end: true,
  };
  const pages = (Object.keys(chapters) as Chapter[]).filter((key) => (r.seconds ? show[key] : key === 'intro'));
  return { pages, film, mix, quiz, options, repeat, artistCount, collabs, bside, hearts, profile };
}

export type Story = ReturnType<typeof getStory>;
