import type { LyricLine, Song } from '../types/music';

export const ALIGNMENT_RATE = 8000;
const FRAME_SECONDS = 0.02;
const BANDS = 3;
const MAX_BYTES = 12 * 1024 * 1024;

export function audioFingerprint(samples: Float32Array, right?: Float32Array) {
  const frameSize = ALIGNMENT_RATE * FRAME_SECONDS;
  const frames = Math.floor(samples.length / frameSize);
  const result = new Float32Array(frames * BANDS);
  const filters = [90, 300, 1200, 3200].map(hz => 1 - Math.exp(-2 * Math.PI * hz / ALIGNMENT_RATE));
  const lowpass = new Float64Array(4);
  const energy = new Float64Array(BANDS);
  const previous = new Float64Array(BANDS);
  for (let frame = 0; frame < frames; frame++) {
    energy.fill(0);
    for (let i = frame * frameSize; i < (frame + 1) * frameSize; i++) {
      const sample = right ? (samples[i] + right[i]) * 0.5 : samples[i];
      for (let j = 0; j < lowpass.length; j++) lowpass[j] += filters[j] * (sample - lowpass[j]);
      for (let band = 0; band < BANDS; band++) {
        const value = lowpass[band + 1] - lowpass[band];
        energy[band] += value * value;
      }
    }
    for (let band = 0; band < BANDS; band++) {
      const level = Math.log1p(1000 * energy[band] / frameSize);
      result[frame * BANDS + band] = frame ? level - previous[band] : 0;
      previous[band] = level;
    }
  }
  return result;
}

/** A shift means the corresponding sound occurs that many seconds later in the video. */
export function findRecordingShift(album: Float32Array, video: Float32Array): number | null {
  const albumFrames = Math.floor(album.length / BANDS);
  const videoFrames = Math.floor(video.length / BANDS);
  const window = Math.round(7 / FRAME_SECONDS);
  const maxShift = Math.min(Math.round(65 / FRAME_SECONDS), Math.abs(videoFrames - albumFrames) + 500);
  if (Math.min(albumFrames, videoFrames) < 4 * window) return null;
  const videoEnergy = new Float64Array(videoFrames + 1);
  for (let frame = 0; frame < videoFrames; frame++) {
    let energy = 0;
    for (let band = 0; band < BANDS; band++) energy += video[frame * BANDS + band] ** 2;
    videoEnergy[frame + 1] = videoEnergy[frame] + energy;
  }
  const anchors: number[] = [];
  for (const fraction of [0.12, 0.23, 0.35, 0.48, 0.62, 0.74, 0.85]) {
    const start = Math.round((albumFrames - window) * fraction);
    let referenceEnergy = 0;
    for (let i = start * BANDS; i < (start + window) * BANDS; i++) referenceEnergy += album[i] ** 2;
    if (referenceEnergy < 0.02) continue;
    const score = (shift: number) => {
      const from = start + shift;
      if (from < 0 || from + window > videoFrames) return -1;
      const end = window * BANDS;
      let cross = 0;
      for (let i = 0; i < end; i++) {
        cross += album[start * BANDS + i] * video[from * BANDS + i];
      }
      const energy = videoEnergy[from + window] - videoEnergy[from];
      return energy ? cross / Math.sqrt(referenceEnergy * energy) : -1;
    };
    let bestShift = 0;
    let best = -1;
    const scores = new Float32Array(maxShift * 2 + 1);
    // An onset can be narrower than two frames, so skipping alternate offsets can miss the correct peak.
    for (let shift = -maxShift; shift <= maxShift; shift++) {
      const value = score(shift);
      scores[shift + maxShift] = value;
      if (value > best) { best = value; bestShift = shift; }
    }
    let alternative = -1;
    for (let shift = -maxShift; shift <= maxShift; shift++) {
      if (Math.abs(shift - bestShift) > 12) alternative = Math.max(alternative, scores[shift + maxShift]);
    }
    if (best >= 0.55 && best - alternative >= 0.1) anchors.push(bestShift);
  }
  if (anchors.length < 3) return null;
  anchors.sort((a, b) => a - b);
  const median = anchors[Math.floor(anchors.length / 2)];
  if (anchors.filter(shift => Math.abs(shift - median) <= 4).length < Math.max(3, anchors.length - 1)) return null;
  return Math.round(median * FRAME_SECONDS * 1000);
}

async function recordingFingerprint(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) {
    await response.body?.cancel();
    return null;
  }
  const declared = Number(response.headers.get('content-length'));
  if (declared > MAX_BYTES || !response.body) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  let buffer = new Uint8Array(declared > 0 ? declared : 256 * 1024);
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (signal.aborted || bytes + value.length > MAX_BYTES) { await reader.cancel(); return null; }
    if (bytes + value.length > buffer.length) {
      const grown = new Uint8Array(Math.min(MAX_BYTES, Math.max(buffer.length * 2, bytes + value.length)));
      grown.set(buffer.subarray(0, bytes));
      buffer = grown;
    }
    buffer.set(value, bytes);
    bytes += value.length;
  }
  reader.releaseLock();
  if (signal.aborted) return null;
  const encoded = buffer.byteLength === bytes ? buffer.buffer : buffer.slice(0, bytes).buffer;
  const context = new OfflineAudioContext(1, 1, ALIGNMENT_RATE);
  const decoded = await context.decodeAudioData(encoded);
  if (signal.aborted || decoded.duration > 8 * 60) return null;
  return audioFingerprint(decoded.getChannelData(0), decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : undefined);
}

// OfflineAudioContext decoding cannot be cancelled. Serialize work across song
// changes too, so abandoned decodes cannot pile up when skipping tracks quickly.
let alignmentWork: Promise<unknown> = Promise.resolve();
export function alignRecordings(albumUrl: string, videoUrl: string, signal: AbortSignal): Promise<number | null> {
  const run = async () => {
    if (signal.aborted) return null;
    const album = await recordingFingerprint(albumUrl, signal);
    if (!album || signal.aborted) return null;
    const video = await recordingFingerprint(videoUrl, signal);
    return video && !signal.aborted ? findRecordingShift(album, video) : null;
  };
  const result = alignmentWork.then(run, run);
  alignmentWork = result.then(() => undefined, () => undefined);
  return result;
}

export function moveLyrics(lines: LyricLine[], offsetMs: number): LyricLine[] {
  const shift = offsetMs / 1000;
  return lines.map(line => ({
    ...line,
    time: Math.max(0, line.time + shift),
    words: line.words?.map(word => ({ ...word, start: word.start + shift, end: word.end + shift })),
  }));
}

export function findAlbumVersion(song: Song, candidates: Song[]) {
  const normalize = (value: string) => value.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const titleKey = (value: string) => normalize(value.replace(/\s*\((?:feat\.?|ft\.?|cùng với)\s+[^)]+\)\s*$/i, ''));
  const artistKeys = (value: string) => value.split(/[,;&]|\s+[x×]\s+/i).map(normalize).filter(Boolean);
  const title = titleKey(song.title);
  const artists = artistKeys(song.artist);
  const duration = song.duration;
  if (!duration) return undefined;
  const artistMatch = (candidate: Song) => {
    if (normalize(candidate.artist) === normalize(song.artist) || (song.artistId && song.artistId === candidate.artistId)) return 2;
    return artistKeys(candidate.artist).some(name => name.length >= 3 && artists.includes(name)) ? 1 : 0;
  };
  return candidates
    .map(candidate => ({ candidate, score: artistMatch(candidate) }))
    .filter(({ candidate, score }) => score > 0 && candidate.id !== song.id && candidate.album && candidate.duration
      && titleKey(candidate.title) === title && Math.abs(candidate.duration - duration) <= 180)
    .sort((a, b) => b.score - a.score)[0]?.candidate;
}
