import type { Story } from '../services/recapStory';
import { useEffect, useState } from 'react';
import { ArrowRight, Download, Headphones, LoaderCircle, Pause, Play, RotateCcw, Share2, Trophy } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { Cover, RecordArt, Spark } from './RecapArt';
import { SavePlaylist } from './RecapStory';
import type { Recap, RecapTrack } from '../services/recap';
import { duration, listening, makePoster, number } from '../services/recapPoster';
import { nativeShare, saveFile } from '../services/shareFile';

export function Intro({
  recap,
  name,
  start,
  count,
}: {
  recap: Recap;
  name: string;
  start: () => void;
  count: number;
}) {
  return (
    <section className="yr-slide yr-intro">
      <div className="yr-copy">
        <h1>
          <span>
            Recap
            <Spark />
          </span>
          <em>{recap.year}</em>
        </h1>
        {recap.seconds > 0 ? (
          <>
            <p>
              Một năm âm nhạc của <b>{name === 'Haruna Listener' ? 'bạn' : name || 'bạn'}</b>
            </p>
            <button className="yr-primary" type="button" onClick={start}>
              Bắt đầu <ArrowRight size={22} />
            </button>
            <small className="yr-length">{count} phần · Vuốt hoặc dùng phím mũi tên</small>
          </>
        ) : (
          <>
            <p>
              Chưa có lượt nghe nào trong năm {recap.year}.<br />
              Phát một bài để bắt đầu Recap của bạn.
            </p>
            <button className="yr-primary" type="button" onClick={start}>
              <Headphones size={21} /> Khám phá nhạc
            </button>
          </>
        )}
      </div>
      <RecordArt src={recap.songs[0]?.thumbnail || ''} />
    </section>
  );
}

export function Timeline({ recap, stop }: { recap: Recap; stop: () => void }) {
  const [month, setMonth] = useState(recap.peakMonth);
  const [count, unit] = listening(recap.seconds);
  const top = recap.monthLeaders[month];
  const max = recap.months[recap.peakMonth];
  return (
    <section className="yr-slide yr-time">
      <div>
        <div className="yr-eyebrow">
          <Headphones size={18} /> Thời gian nghe
        </div>
        <h2 className="yr-total" data-long={count.length >= 7}>
          {count} <span>{unit}</span>
        </h2>
        <p>
          {recap.seconds >= 3600 ? 'Tương đương ' + duration(recap.seconds) + ' · ' : ''}
          {number(recap.plays)} lượt phát
        </p>
        <div className="yr-numbers">
          <span>
            <b>{number(recap.songs.length)}</b> bài hát
          </span>
          <span>
            <b>{number(recap.artists.length)}</b> nghệ sĩ
          </span>
          <span>
            <b>{recap.months.filter(Boolean).length}</b> tháng
          </span>
        </div>
      </div>
      <div className="yr-chart">
        <h3 aria-live="polite">
          Tháng {month + 1} <span>{duration(recap.months[month])}</span>
        </h3>
        <div className="yr-bars" role="group" aria-label="Chọn tháng để xem chi tiết">
          {recap.months.map((seconds, i) => (
            <button
              key={i}
              type="button"
              aria-label={'Tháng ' + (i + 1) + ', ' + duration(seconds)}
              aria-pressed={month === i}
              onClick={() => {
                stop();
                setMonth(i);
              }}
            >
              <span>
                <i style={{ height: Math.max(2, (100 * seconds) / max) + '%', animationDelay: i * 36 + 'ms' }} />
              </span>
              {i + 1}
            </button>
          ))}
        </div>
        {top ? (
          <div className="yr-chart-lead">
            <Cover src={top.thumbnail} />
            <div>
              <small>{month === recap.peakMonth ? 'Tháng nghe nhiều nhất' : 'Dẫn đầu tháng ' + (month + 1)}</small>
              <strong title={top.title}>{top.title}</strong>
            </div>
          </div>
        ) : (
          <p>Tháng này chưa có dữ liệu nghe nhạc.</p>
        )}
      </div>
    </section>
  );
}

export function Encore({ recap, listen }: { recap: Recap; listen: (song: RecapTrack) => void }) {
  const { currentSong, isPlaying } = usePlayer();
  const { track, months } = recap.encore!;
  const playing = isPlaying && currentSong?.id === track.id;
  return (
    <section className="yr-slide yr-encore">
      <div className="yr-return">
        <div className="yr-eyebrow">
          <Spark /> Bài hát đồng hành
        </div>
        <h2>
          {months.length} <em>tháng</em>
        </h2>
        <p>
          Từ tháng {months[0] + 1} đến tháng {months[months.length - 1] + 1}, bạn đã dành{' '}
          <b>{duration(track.seconds)}</b> cho bài này.
        </p>
        <button type="button" className="yr-primary" onClick={() => listen(track)}>
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          {playing ? 'Tạm dừng' : 'Nghe lại'}
        </button>
      </div>
      <div className="yr-ticket">
        <div className="yr-stub">
          <strong>
            <Spark /> Haruna Music
          </strong>{' '}
          <span>RECAP / {recap.year}</span>
        </div>
        <div className="yr-pass">
          <Cover src={track.thumbnail} large />
          <div>
            <h3 title={track.title}>{track.title}</h3>
            <p>{track.artist}</p>
          </div>
        </div>
        <ol aria-label="Các tháng đã nghe">
          {recap.months.map((_, i) => (
            <li
              key={i}
              data-on={months.includes(i)}
              aria-label={'Tháng ' + (i + 1) + (months.includes(i) ? ' đã nghe' : ' chưa nghe')}
            >
              {i + 1}
            </li>
          ))}
        </ol>
        <div className="yr-tear">
          <span aria-hidden="true" />
          <strong>{number(track.plays)} lượt phát</strong>
        </div>
      </div>
    </section>
  );
}

const rankNames = { songs: 'Bài hát', artists: 'Nghệ sĩ', albums: 'Album' };
type RankingProps = {
  recap: Recap;
  kind: keyof typeof rankNames;
  listen: (song: RecapTrack) => void;
  stop: () => void;
};

export function Ranking({ recap, kind, listen, stop }: RankingProps) {
  const { currentSong, isPlaying } = usePlayer();
  const [chosen, setChosen] = useState(0);
  const items = recap[kind].slice(0, 5);
  const active = items[chosen];
  const track = 'lead' in active ? active.lead : active;
  const showStreak =
    kind === 'artists' && recap.streak?.title.toLocaleLowerCase() === active.title.toLocaleLowerCase();
  return (
    <section className={'yr-slide yr-ranking yr-' + kind}>
      <div className="yr-podium" key={chosen}>
        <RecordArt src={active.thumbnail} rank={chosen + 1} />
        <div className="yr-feature">
          <h3 title={active.title}>{active.title}</h3>
          <p>
            {showStreak
              ? 'Dẫn đầu ' + recap.streak!.length + ' tháng liên tiếp từ tháng ' + (recap.streak!.start + 1)
              : kind === 'artists'
                ? 'Bài nổi bật · ' + track.title
                : track.artist}
          </p>
        </div>
      </div>
      <div className="yr-leaders">
        <div className="yr-eyebrow">
          <Trophy size={18} /> Theo thời gian nghe
        </div>
        <h2>
          {rankNames[kind]} <em>nổi bật</em>
        </h2>
        <ol>
          {items.map((item, i) => {
            const song = 'lead' in item ? item.lead : item;
            const playing = currentSong?.id === song.id && isPlaying;
            return (
              <li key={i} data-active={i === chosen} style={{ animationDelay: i * 55 + 'ms' }}>
                <button
                  type="button"
                  className="yr-rank-row"
                  aria-pressed={chosen === i}
                  onClick={() => {
                    stop();
                    setChosen(i);
                  }}
                >
                  <span className="yr-index">{i + 1}</span>
                  <Cover src={item.thumbnail} />
                  <span className="yr-item">
                    <strong title={item.title}>{item.title}</strong>
                    <small>
                      {duration(item.seconds)} · {number(item.plays)} lượt phát
                    </small>
                  </span>
                </button>
                <button
                  type="button"
                  className="yr-row-play"
                  onClick={() => {
                    setChosen(i);
                    listen(song);
                  }}
                  title={(playing ? 'Tạm dừng ' : 'Nghe ') + song.title}
                  aria-label={(playing ? 'Tạm dừng ' : 'Nghe ') + song.title}
                >
                  {playing ? <Pause size={17} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

export function Finale({
  recap,
  profile,
  restart,
}: {
  recap: Recap;
  profile: Story['profile'];
  restart: () => void;
}) {
  const [personal, setPersonal] = useState(false);
  const [file, setFile] = useState<File>();
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const name = 'Haruna Recap ' + recap.year;
  const top = recap.songs.slice(0, 50);

  useEffect(() => {
    let cancelled = false,
      url = '';
    void makePoster(recap, personal ? profile : null)
      .then((png) => {
        if (cancelled) return;
        url = URL.createObjectURL(png);
        setSrc(url);
        setFile(png);
      })
      .catch(() => {
        if (!cancelled) setError('Không thể tạo thẻ.');
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recap, retry, profile, personal]);

  const send = async (share: boolean) => {
    if (!file || busy) return;
    setError('');
    setBusy(true);
    try {
      if (share) await navigator.share({ files: [file], title: name });
      else await saveFile(file);
    } catch (e) {
      if (
        !(e instanceof DOMException && e.name === 'AbortError') &&
        !(e instanceof Error && /cancel/i.test(e.message))
      )
        setError('Chưa lưu được thẻ. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const share = file && !nativeShare && navigator.canShare?.({ files: [file] });
  return (
    <section className="yr-slide yr-finale">
      <div className="yr-print">
        {src ? (
          <img
            src={src}
            alt={
              personal && profile
                ? profile.name + ' · ' + profile.reason
                : 'Thẻ Recap ' + recap.year + ' · ' + duration(recap.seconds) + ' · ' + recap.songs[0].title
            }
          />
        ) : error ? (
          <button
            className="yr-secondary"
            type="button"
            onClick={() => {
              setError('');
              setRetry((r) => r + 1);
            }}
          >
            Thử lại
          </button>
        ) : (
          <LoaderCircle className="yr-spin" size={32} aria-label="Đang tạo thẻ" />
        )}
      </div>
      <div className="yr-actions">
        <div className="yr-eyebrow">
          <Spark /> Haruna Recap · {recap.year}
        </div>
        <h2>
          Gói lại <em>một năm.</em>
        </h2>
        {profile ? (
          <div className="yr-options" role="group" aria-label="Chọn thẻ để lưu">
            {['Tổng kết', 'Gu nghe'].map((title, i) => (
              <button
                key={title}
                type="button"
                disabled={busy}
                aria-pressed={personal === Boolean(i)}
                onClick={() => {
                  if (personal !== Boolean(i)) {
                    setFile(undefined);
                    setError('');
                    setSrc('');
                    setPersonal(Boolean(i));
                  }
                }}
              >
                {title}
              </button>
            ))}
          </div>
        ) : (
          <p>Lưu thẻ kỷ niệm hoặc tạo playlist từ {top.length} bài bạn nghe nhiều nhất.</p>
        )}
        <div className="yr-files">
          <button type="button" className="yr-primary" disabled={!file || busy} onClick={() => void send(false)}>
            {nativeShare ? <Share2 size={19} /> : <Download size={19} />} {nativeShare ? 'Chia sẻ thẻ' : 'Lưu ảnh'}
          </button>
          {share && (
            <button type="button" className="yr-secondary" disabled={busy} onClick={() => void send(true)}>
              <Share2 size={18} /> Chia sẻ
            </button>
          )}
        </div>
        <SavePlaylist recap={recap} />
        <button type="button" className="yr-again" onClick={restart}>
          <RotateCcw size={16} /> Xem lại
        </button>
        {error && <small role="status">{error}</small>}
      </div>
    </section>
  );
}
