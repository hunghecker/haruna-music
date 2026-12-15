export interface Song {
  id: string; // YouTube videoId, sc:<trackId> or local-<uuid>
  soundCloudUrl?: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  thumbnail: string;
  duration?: number; // seconds
  durationText?: string;
  isLocal?: boolean;
  isMusicVideo?: boolean;
  localUrl?: string;
}

export interface AlbumItem {
  id: string; // browseId
  title: string;
  subtitle: string;
  thumbnail: string;
  type: 'album' | 'playlist' | 'artist';
}

export interface HomeSection {
  title: string;
  items: Array<
    | { kind: 'song'; song: Song }
    | { kind: 'card'; card: AlbumItem }
  >;
}

export interface MoodChip {
  title: string;
  params: string;
}

export interface LyricLine {
  time: number; // seconds
  text: string;
  words?: { start: number; end: number; from: number; to: number }[];
}

export interface LyricsResult {
  source: string;
  synced: LyricLine[];
  plain: string;
}

export interface UserPlaylist {
  id: string;
  name: string;
  createdAt: number;
  songs: Song[];
  sourceUrl?: string;
}

export type GlassBlurLevel = 'off' | 'low' | 'high';
export type RepeatMode = 'off' | 'all' | 'one';
export type NavTab = 'home' | 'search' | 'library' | 'mochy' | 'settings';
export type PlayerStyle = 'classic' | 'flagship' | 'turntable' | 'ipod' | 'poster' | 'timeline' | 'lyrics'
  | 'video' | 'bedside' | 'bedsideTiles';

export interface ListeningStats {
  totalSeconds: number;
  totalPlays: number;
  joinedAt: number;
  userId: string;
}

export interface EqPreset {
  name: string;
  gains: [number, number, number, number, number]; // 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz
}

export interface AppSettings {
  username: string;
  glassBlur: GlassBlurLevel;
  theme?: 'light' | 'dark';
  pureBlack: boolean;
  autoQueue: boolean;
  eqEnabled: boolean;
  eqGains: [number, number, number, number, number];
  pipedFallback: string;
  hl: string;
  gl: string;
  playerTone?: number;
  playerStyle: PlayerStyle;
  playbackRate: number;
  preservePitch: boolean;
  crossfadeSeconds: number;
}
