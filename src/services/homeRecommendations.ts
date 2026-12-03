import { fetchHome, fetchRadioQueue, searchMusic } from './innertube';
import type { HomeSection, Song } from '../types/music';

const discoveryTopics = [
  ['Pop Việt', 'V-pop nhạc Việt đang thịnh hành'],
  ['R&B và Indie Việt', 'nhạc R&B indie Việt mới'],
  ['Rap và Hip-hop', 'rap hip hop Việt đang thịnh hành'],
  ['Nhạc chill', 'nhạc chill Việt acoustic lofi'],
  ['Pop quốc tế', 'global pop hits new music'],
  ['K-pop', 'K-pop mới nhất popular songs'],
] as const;
let rotation = Math.floor(Math.random() * discoveryTopics.length);

export function recommendationId(item: HomeSection['items'][number]) {
  return item.kind === 'song' ? `song:${item.song.id}` : `card:${item.card.id}`;
}

function songSection(title: string, songs: Song[]): HomeSection {
  return { title, items: songs.map(song => ({ kind: 'song', song })) };
}

function pickSeeds(history: Song[], liked: Song[]) {
  const seeds = new Map<string, Song>();
  for (const song of [...history.slice(0, 16), ...liked.slice(0, 16)]) {
    if (song.isLocal || !/^[\w-]{11}$/.test(song.id)) continue;
    const key = song.artist.trim().toLocaleLowerCase() || song.id;
    if (!seeds.has(key)) seeds.set(key, song);
  }
  return [...seeds.values()];
}

function pickItems(items: HomeSection['items'], seen: Set<string>, lowerPriority: Set<string>) {
  const fresh: typeof items = [];
  const familiar: typeof items = [];
  const rowIds = new Set<string>();
  for (const item of items) {
    const id = recommendationId(item);
    if (seen.has(id) || rowIds.has(id)) continue;
    rowIds.add(id);
    (lowerPriority.has(id) ? familiar : fresh).push(item);
  }
  const selected = [...fresh, ...familiar].slice(0, 16);
  for (const item of selected) seen.add(recommendationId(item));
  return selected;
}

export async function loadHomeRecommendations({ mood, history, liked, previous, append, signal }: {
  mood?: string;
  history: Song[];
  liked: Song[];
  previous: HomeSection[];
  append: boolean;
  signal: AbortSignal;
}) {
  const round = rotation++;
  const home = fetchHome(mood, signal);
  const discovery: Promise<HomeSection>[] = [];

  if (!mood) {
    const seeds = pickSeeds(history, liked);
    const seed = seeds.length ? seeds[round % seeds.length] : undefined;
    if (seed) {
      discovery.push(fetchRadioQueue(seed.id, signal).then(songs =>
        songSection(`Vì bạn nghe ${seed.title}`, songs.filter(song => song.id !== seed.id))));
    }
    const [label, query] = discoveryTopics[round % discoveryTopics.length];
    discovery.push(searchMusic(query, 'songs', signal).then(result => songSection(label, result.songs)));
    discovery.push(searchMusic(`nhạc Việt mới phát hành ${new Date().getFullYear()}`, 'songs', signal)
      .then(result => songSection('Khám phá nhạc mới', result.songs)));
  }

  const [base, ...extras] = await Promise.allSettled([home, ...discovery] as const);
  if (base.status === 'rejected' && extras.every(item => item.status === 'rejected')) throw base.reason;

  const rows = extras.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  if (base.status === 'fulfilled') rows.push(...base.value.sections);
  const previousIds = previous.flatMap(section => section.items.map(recommendationId));
  const seen = new Set(append ? previousIds : []);
  const lowerPriority = new Set([...previousIds, ...history.map(song => `song:${song.id}`)]);
  const sections = new Map((append ? previous : []).map(section => [section.title, section]));
  let added = 0;
  for (const row of rows) {
    const split = previous.length ? (round * 7) % row.items.length : 0;
    const rotated = [...row.items.slice(split), ...row.items.slice(0, split)];
    const items = pickItems(rotated, seen, lowerPriority);
    if (!items.length) continue;
    const existing = sections.get(row.title);
    sections.set(row.title, { title: row.title, items: [...(existing?.items ?? []), ...items] });
    added += items.length;
  }
  return { sections: [...sections.values()], chips: base.status === 'fulfilled' ? base.value.chips : [], added };
}
