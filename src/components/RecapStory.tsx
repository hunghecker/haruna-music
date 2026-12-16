import { useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Heart, ListMusic, Pause, Play } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { recapSong, type Recap, type RecapTrack } from '../services/recap';
import { chapters, percent, type Story, type Chapter } from '../services/recapStory';
import { number, duration } from '../services/recapPoster';
import { Cover, Spark } from './RecapArt';

type Listen = (track: RecapTrack) => void;
type Props = {
  chapter: Chapter;
  recap: Recap;
  story: Story;
  stop: () => void;
  listen: Listen;
  guess?: string;
  answer: (id: string) => void;
};
function Hear({ track, listen }: { track: RecapTrack; listen: Listen }) {
  const { currentSong, isPlaying } = usePlayer();
  const playing = currentSong?.id === track.id && isPlaying;
  return (
    <button className="yr-primary" type="button" onClick={() => listen(track)}>
      {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      {playing ? 'Tạm dừng' : 'Nghe lại'}
    </button>
  );
}
function Tag({ children }: { children: string }) {
  return (
    <div className="yr-eyebrow">
      <Spark />
      {children}
    </div>
  );
}

function Switcher({ index, size, choose }: { index: number; size: number; choose: (index: number) => void }) {
  if (size < 2) return null;
  return (
    <div className="yr-switch">
      <button
        type="button"
        className="yr-circle"
        aria-label="Xem mục trước"
        onClick={() => choose((index + size - 1) % size)}
      >
        <ChevronLeft size={19} />
      </button>
      <span aria-live="polite">
        {index + 1} / {size}
      </span>
      <button type="button" className="yr-circle" aria-label="Xem mục sau" onClick={() => choose((index + 1) % size)}>
        <ChevronRight size={19} />
      </button>
    </div>
  );
}

function Film({ recap, story, listen, stop }: Props) {
  const [index, setIndex] = useState(0);
  const { film } = story;
  const { month, lead } = film[index];
  return (
    <section className="yr-slide yr-story yr-film">
      <div className="yr-script">
        <Tag>Qua từng tháng</Tag>
        <h2>
          Tháng <em>{String(month + 1).padStart(2, '0')}</em>
        </h2>
        <p>
          Bạn đã nghe nhạc {duration(recap.months[month])} trong tháng này. Riêng bài đứng đầu chiếm{' '}
          <b>{duration(lead.seconds)}</b>.
        </p>
        <div className="yr-inline">
          <Hear track={recap.songs.find((t) => t.id === lead.id)!} listen={listen} />
          <Switcher
            index={index}
            size={film.length}
            choose={(i) => {
              stop();
              setIndex(i);
            }}
          />
        </div>
      </div>
      <div className="yr-photos" key={month}>
        {film.length > 2 && (
          <div aria-hidden="true">
            <Cover src={film[(index + film.length - 1) % film.length].lead.thumbnail} />
          </div>
        )}
        <div aria-hidden="true">
          <Cover src={film[(index + 1) % film.length].lead.thumbnail} />
        </div>
        <div>
          <Cover src={lead.thumbnail} large />
          <strong>{lead.title}</strong>
          <small>{lead.artist}</small>
        </div>
      </div>
    </section>
  );
}

function Quiz({ story, answer }: Props) {
  return (
    <section className="yr-slide yr-story yr-quiz">
      <div className="yr-script">
        <Tag>Thử trí nhớ</Tag>
        <h2>
          Bài nào bạn nghe <em>lâu nhất?</em>
        </h2>
        <p>Chọn một bài để lật mở kết quả.</p>
      </div>
      <div className="yr-answers">
        {story.options.map((t, i) => (
          <button key={t.id} type="button" onClick={() => answer(t.id)}>
            <i>{'ABC'[i]}</i>
            <Cover src={t.thumbnail} />
            <span>
              <strong>{t.title}</strong>
              <small>{t.artist}</small>
            </span>
            <ArrowRight size={20} />
          </button>
        ))}
      </div>
    </section>
  );
}

function Winner({ recap, guess, listen }: Props) {
  const t = recap.songs[0];
  const tied = t.seconds === recap.songs[1]?.seconds;
  return (
    <section className="yr-slide yr-story yr-winner">
      <div className="yr-script">
        <Tag>
          {guess
            ? guess === t.id
              ? 'Bạn đoán đúng rồi!'
              : 'Bất ngờ chưa? Đáp án là…'
            : tied
              ? 'Đồng hạng nhất'
              : 'Bài hát của năm'}
        </Tag>
        <h2 title={t.title}>{t.title}</h2>
        <div className="yr-credit">{t.artist}</div>
        <p>
          <b>{duration(t.seconds)}</b> cho một bài hát. Đó là <b>{percent(t.seconds, recap.seconds)}</b> thời gian
          nghe nhạc của bạn trong năm {recap.year}.
        </p>
        <Hear track={t} listen={listen} />
      </div>
      <div className="yr-trophy" aria-hidden="true">
        <span>#1</span>
        <Cover src={t.thumbnail} large />
        <Spark />
        <Spark />
        <Spark />
      </div>
    </section>
  );
}

function Replay({ story, listen }: Props) {
  const t = story.repeat!;
  return (
    <section className="yr-slide yr-story yr-replay">
      <div className="yr-script">
        <Tag>Nút phát lại</Tag>
        <h2>
          {number(t.plays)} <em>lượt phát</em>
        </h2>
        <p>Bạn bật bài này nhiều lần nhất trong năm.</p>
        <Hear track={t} listen={listen} />
      </div>
      <div className="yr-cassette">
        <div className="yr-label">
          <b>{t.title}</b>
          <span>{t.artist}</span>
        </div>
        <div className="yr-spools" aria-hidden="true">
          <i />
          <span />
          <i />
        </div>
        <div className="yr-tape-edge">
          <b>▶ A</b> HARUNA STEREO <b>90</b>
        </div>
      </div>
    </section>
  );
}

function Spotlight({ recap, story, listen }: Props) {
  const star = recap.artists[0];
  const value = star.seconds / recap.seconds;
  return (
    <section className="yr-slide yr-story yr-focus">
      <div className="yr-script">
        <Tag>{recap.artists[1]?.seconds === star.seconds ? 'Nghệ sĩ đồng hạng nhất' : 'Nghệ sĩ của năm'}</Tag>
        <h2 title={star.title}>{star.title}</h2>
        <p>
          Bạn đã nghe <b>{number(story.artistCount)} bài</b> của nghệ sĩ này trong <b>{duration(star.seconds)}</b>,
          chiếm {percent(star.seconds, recap.seconds)} thời gian nghe nhạc của bạn.
        </p>
        <Hear track={star.lead} listen={listen} />
      </div>
      <div className="yr-orb">
        <Cover src={star.thumbnail} large />
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="46" />
          <circle cx="50" cy="50" r="46" pathLength="100" strokeDasharray={value * 100 + ' 100'} />
        </svg>
        <b>{percent(star.seconds, recap.seconds)}</b>
      </div>
    </section>
  );
}

const channels = ['#dafa79', '#ff9e61', '#84e6ff'];
function Channels({ story, recap }: Props) {
  const total = recap.seconds;
  const [name, seconds] = story.mix[0];
  let at = 0;
  const sweep = story.mix.map(([, time], i) => {
    const start = at;
    at += (time * 100) / total;
    return channels[i] + ' ' + start + '% ' + at + '%';
  });
  return (
    <section className="yr-slide yr-story yr-mix">
      <div className="yr-script">
        <Tag>Nguồn nhạc</Tag>
        <h2>
          <em>{name}</em>
          <br />
          {story.mix[1][1] === seconds ? 'đồng hạng nhất.' : 'dẫn đầu.'}
        </h2>
        <ul>
          {story.mix.map(([label, time], i) => (
            <li key={label}>
              <i style={{ backgroundColor: channels[i] }} />
              {label}
              <b>{duration(time)}</b>
              <small>{percent(time, total)}</small>
            </li>
          ))}
        </ul>
      </div>
      <div
        className="yr-pie"
        style={{ backgroundImage: 'conic-gradient(' + sweep.join(',') + ')' }}
        aria-hidden="true"
      >
        <div>
          <strong>{percent(seconds, total)}</strong>
          <small>{name}</small>
        </div>
      </div>
    </section>
  );
}

function Gems({ story, kind, listen, stop }: Props & { kind: 'collab' | 'hearted' | 'bside' }) {
  const [index, setIndex] = useState(0);
  const { isLiked, toggleLike } = usePlayer();
  const list = kind === 'collab' ? story.collabs : kind === 'hearted' ? story.hearts : story.bside;
  const current = list[index];
  const liked = isLiked(current.id);
  const count = number(list.length);
  return (
    <section className={'yr-slide yr-story yr-gems yr-' + kind}>
      <div className="yr-script">
        <Tag>{chapters[kind]}</Tag>
        <h2>
          {kind === 'collab' ? (
            <>
              Khi họ <em>hát cùng nhau.</em>
            </>
          ) : kind === 'hearted' ? (
            <>
              Nghe rồi <em>thương.</em>
            </>
          ) : (
            <>
              Thử nghe <em>lần nữa?</em>
            </>
          )}
        </h2>
        <p>
          {kind === 'collab'
            ? count + ' bài trong năm có nhiều nghệ sĩ cùng góp mặt.'
            : kind === 'hearted'
              ? count + ' bài bạn nghe trong năm đã có trong mục Yêu thích.'
              : 'Bạn mới nghe ' + count + ' bài đúng một lần. Bài nào xứng đáng được thả tim?'}
        </p>
        <div className="yr-inline">
          <Hear track={current} listen={listen} />
          <Switcher
            size={list.length}
            index={index}
            choose={(i) => {
              stop();
              setIndex(i);
            }}
          />
        </div>
      </div>
      <div className="yr-single" key={current.id}>
        <Cover src={current.thumbnail} large />
        <div>
          <strong title={current.title}>{current.title}</strong>
          <small>{current.artist}</small>
        </div>
        <button
          type="button"
          className="yr-circle"
          aria-label={liked ? 'Bỏ thích' : 'Yêu thích'}
          aria-pressed={liked}
          onClick={() => {
            stop();
            toggleLike(recapSong(current));
          }}
        >
          <Heart fill={liked ? 'currentColor' : 'none'} size={21} />
        </button>
      </div>
    </section>
  );
}

function Profile({ story, recap }: Props) {
  const style = story.profile!;
  return (
    <section className="yr-slide yr-story yr-profile">
      <div className="yr-script">
        <Tag>Gu nghe của bạn</Tag>
        <h2>{style.name}</h2>
        <p>{style.reason}</p>
      </div>
      <div className="yr-flower" aria-hidden="true">
        <svg viewBox="-210 -210 420 420">
          {Array.from({ length: style.shape * 4 }, (_, i) => {
            const n = style.shape * 4;
            return (
              <ellipse
                key={i}
                cx={0}
                cy={0}
                rx={118 + 76 * Math.cos((i * Math.PI) / 4)}
                ry={60 + i * 1.5}
                transform={'rotate(' + (180 * i) / n + ')'}
                fill="#210b380a"
                stroke={'hsl(' + (287 + i * 3) + ',95%,79%)'}
                strokeWidth={4}
              />
            );
          })}
        </svg>
        <span>
          <Spark />
          {recap.year}
        </span>
      </div>
    </section>
  );
}

export function SavePlaylist({ recap }: { recap: Recap }) {
  const { playlists, createPlaylist } = usePlayer();
  const name = 'Haruna Recap ' + recap.year;
  const top = recap.songs.slice(0, 50);
  const saved = playlists.some(
    (p) => p.name === name && p.songs.length === top.length && p.songs.every((t, i) => t.id === top[i].id),
  );
  return (
    <button
      type="button"
      className="yr-secondary"
      disabled={saved}
      onClick={() => createPlaylist(name, top.map(recapSong))}
    >
      {saved ? <Check size={19} /> : <ListMusic size={20} />}{' '}
      {saved ? 'Đã lưu vào thư viện' : 'Lưu playlist ' + recap.year}
    </button>
  );
}

function Mixtape({ recap, stop }: Props) {
  const { playSong, currentSong, isPlaying, queue, togglePlay } = usePlayer();
  const top = recap.songs.slice(0, 50);
  const covers = top.slice(0, 5);
  const center = (covers.length - 1) / 2;
  const active =
    currentSong &&
    queue.length >= top.length &&
    top.every((t, i) => queue[i].id === t.id) &&
    top.some((t) => t.id === currentSong.id);
  const playing = active && isPlaying;
  return (
    <section className="yr-slide yr-story yr-playlist">
      <div className="yr-script">
        <Tag>Playlist của năm</Tag>
        <h2>
          <em>{top.length} bài.</em>
          <br />
          Một năm.
        </h2>
        <p>Nghe lại những bài bạn dành nhiều thời gian nhất, bắt đầu từ vị trí số 1.</p>
        <div className="yr-inline">
          <button
            type="button"
            className="yr-primary"
            onClick={() => {
              stop();
              if (active) {
                togglePlay();
                return;
              }
              const songs = top.map(recapSong);
              playSong(songs[0], songs);
            }}
          >
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}{' '}
            {playing ? 'Tạm dừng' : active ? 'Tiếp tục' : 'Phát tất cả'}
          </button>
          <SavePlaylist recap={recap} />
        </div>
      </div>
      <div className="yr-crate" aria-hidden="true">
        {covers.map((t, i) => (
          <div
            key={t.id}
            style={{
              transform: 'rotate(' + (i - center) * 9 + 'deg) translateX(' + (i - center) * 12 + '%)',
              zIndex: 6 - i,
            }}
          >
            <Cover src={t.thumbnail} large={i === 0} />
            {i === 0 && (
              <span>
                <Spark /> Recap {recap.year}
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function StorySlide(props: Props) {
  switch (props.chapter) {
    case 'film':
      return <Film {...props} />;
    case 'quiz':
      return <Quiz {...props} />;
    case 'winner':
      return <Winner {...props} />;
    case 'replay':
      return <Replay {...props} />;
    case 'focus':
      return <Spotlight {...props} />;
    case 'mix':
      return <Channels {...props} />;
    case 'collab':
    case 'hearted':
    case 'bside':
      return <Gems {...props} kind={props.chapter} />;
    case 'profile':
      return <Profile {...props} />;
    case 'tape':
      return <Mixtape {...props} />;
    default:
      return null;
  }
}
