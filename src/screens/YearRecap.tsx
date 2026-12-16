import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, ChevronDown, LayoutGrid, Pause, Play, Share2, X } from 'lucide-react';
import { chapters, getStory } from '../services/recapStory';
import { StorySlide } from '../components/RecapStory';
import { HarunaLogo } from '../components/MochyIcons';
import { Cover } from '../components/RecapArt';
import { Encore, Finale, Intro, Ranking, Timeline } from '../components/RecapSlides';
import { getRecapYears, getYearRecap, recapSong, type RecapTrack } from '../services/recap';
import { usePlayer } from '../context/PlayerContext';

export { RecapEntry } from '../components/RecapArt';

const tracks = Array.from({ length: 22 }, (_, i) => (
  <path key={i} d={`M-40 ${790 - i * 7} C380 ${300 + i * 28}, 770 ${1190 - i * 19}, 1530 ${100 + i * 23}`} />
));

type Props = { onBack: () => void; onExplore: () => void };

export function YearRecap({ onBack, onExplore }: Props) {
  const { currentSong, isPlaying, isLoading, settings, togglePlay, playSong, streamError, likedSongs } = usePlayer();
  const [{ defaultYear, years }] = useState(getRecapYears);
  const [year, setYear] = useState(defaultYear);
  const [likes] = useState(() => likedSongs.map(({ id }) => ({ id })));
  const [guess, setGuess] = useState<string>();
  const [menu, setMenu] = useState(false);
  const indexButton = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState<'manual' | 'playing' | 'paused'>('manual');
  const auto = mode === 'playing';
  const pause = () => setMode((m) => (m === 'playing' ? 'paused' : m));
  const [hidden, setHidden] = useState(document.hidden);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const touch = useRef<[number, number] | null>(null);
  // Freeze the ranking during the story, including while replaying a song.
  const recap = useMemo(() => getYearRecap(year), [year]);
  const story = useMemo(() => getStory(recap, likes), [recap, likes]);
  const { pages } = story;
  const last = pages.length - 1;
  const chapter = pages[page];
  const previous = useRef(0);
  const direction = previous.current <= page ? 1 : -1;
  const canAnimate = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const go = (i: number, autoplay = false) => {
    if (i < 0 || i > last) return;
    if (menu) indexButton.current?.focus();
    setMenu(false);
    setGuess(undefined);
    previous.current = page;
    setPage(i);
    setMode(autoplay && i < last ? 'playing' : 'manual');
    if (body.current) body.current.scrollTop = 0;
  };

  useEffect(() => {
    const el = dialog.current!;
    const root = document.documentElement;
    const old = root.style.overflow;
    root.style.overflow = 'hidden';
    el.showModal();
    el.focus({ preventScroll: true });
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      root.style.overflow = old;
      el.close();
    };
  }, []);

  const listen = (song: RecapTrack) => {
    pause();
    if (currentSong?.id === song.id) {
      togglePlay();
      return;
    }
    const queue = recap.songs.slice(0, 50).map(recapSong);
    const selected = queue.find((item) => item.id === song.id);
    const track = selected || recapSong(song);
    playSong(track, selected ? queue : [track, ...queue]);
  };

  const selection = currentSong || recap.songs[0];
  return createPortal(
    <dialog
      className="yr"
      ref={dialog}
      data-chapter={chapter}
      aria-label={'Haruna Recap ' + year}
      onCancel={(event) => {
        event.preventDefault();
        if (menu) {
          setMenu(false);
          indexButton.current?.focus();
        } else onBack();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Tab') pause();
        if (menu) return;
        if (e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          go(page + (e.key === 'ArrowLeft' ? -1 : 1));
        }
      }}
    >
      <div className="yr-glow" aria-hidden="true" />
      <svg className="yr-waves" aria-hidden="true" viewBox="0 0 1440 900" preserveAspectRatio="none">
        {tracks}
      </svg>
      <div className="yr-layout">
        <header className="yr-header">
          <div className="yr-brand">
            <HarunaLogo size={34} /> Haruna<span> Music</span>
          </div>
          {last > 0 && (
            <button
              ref={indexButton}
              type="button"
              className="yr-index-btn"
              aria-expanded={menu}
              aria-label={menu ? 'Đóng mục lục' : 'Mục lục Recap'}
              title="Mục lục Recap"
              onClick={() => {
                pause();
                setMenu(!menu);
              }}
            >
              <LayoutGrid size={17} />
              <span>
                {page + 1}/{pages.length}
              </span>
            </button>
          )}
          <label className="yr-year">
            <select
              aria-label="Năm tổng kết"
              value={year}
              onFocus={pause}
              onPointerDown={pause}
              onChange={(e) => {
                setYear(Number(e.target.value));
                go(0);
              }}
            >
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
          {recap.seconds > 0 && chapter !== 'end' && (
            <button
              className="yr-circle"
              type="button"
              title="Xem thẻ chia sẻ"
              aria-label="Xem thẻ chia sẻ"
              onClick={() => go(last)}
            >
              <Share2 size={19} />
            </button>
          )}
          <button className="yr-circle" type="button" aria-label="Đóng Recap" title="Đóng Recap" onClick={onBack}>
            <X size={22} />
          </button>
        </header>
        {menu && (
          <nav className="yr-contents" aria-label="Mục lục Recap">
            <h2>
              Recap <em>{year}</em>
            </h2>
            <div>
              {pages.map((key, i) => (
                <button key={key} type="button" onClick={() => go(i)} aria-current={i === page ? 'step' : undefined}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  {chapters[key]}
                </button>
              ))}
            </div>
          </nav>
        )}
        <div className="yr-reader" hidden={menu}>
          {last > 0 && (
            <nav className="yr-progress" aria-label="Các phần Recap">
              {pages.map((key, i) => (
                <button
                  type="button"
                  key={key}
                  title={chapters[key]}
                  aria-label={chapters[key]}
                  aria-current={i === page ? 'step' : undefined}
                  onClick={() => go(i)}
                >
                  <span>
                    {i <= page && (
                      <i
                        key={year + '-' + page}
                        className={i === page && mode !== 'manual' ? 'yr-running' : ''}
                        style={{
                          animationDuration: chapter === 'quiz' ? '12s' : chapter === 'film' ? '11s' : '9s',
                          animationPlayState: hidden || !auto ? 'paused' : 'running',
                        }}
                        onAnimationEnd={() => {
                          if (auto && i === page) go(i + 1, true);
                        }}
                      />
                    )}
                  </span>
                </button>
              ))}
            </nav>
          )}
          <div
            ref={body}
            className="yr-stage"
            onWheel={pause}
            onTouchStart={(e) => {
              if (chapter !== 'quiz') pause();
              const point = e.touches[0];
              touch.current =
                e.touches.length === 1 && !(e.target as Element).closest('.yr-bars')
                  ? [point.clientX, point.clientY]
                  : null;
            }}
            onTouchCancel={() => {
              touch.current = null;
            }}
            onTouchEnd={(e) => {
              if (!touch.current) return;
              const dx = e.changedTouches[0].clientX - touch.current[0];
              const dy = e.changedTouches[0].clientY - touch.current[1];
              touch.current = null;
              if (Math.abs(dx) > 54 && Math.abs(dx) > 1.6 * Math.abs(dy)) go(page + (dx < 0 ? 1 : -1));
            }}
          >
            <div className="yr-chapter" key={year + '-' + chapter} data-direction={direction}>
              {chapter === 'intro' && (
                <Intro
                  count={pages.length}
                  recap={recap}
                  name={settings.username}
                  start={last ? () => go(1, canAnimate()) : onExplore}
                />
              )}
              {chapter === 'time' && <Timeline recap={recap} stop={pause} />}
              {(chapter === 'songs' || chapter === 'artists' || chapter === 'albums') && (
                <Ranking kind={chapter} recap={recap} listen={listen} stop={pause} />
              )}
              {chapter === 'encore' && <Encore recap={recap} listen={listen} />}
              <StorySlide
                recap={recap}
                chapter={chapter}
                story={story}
                listen={listen}
                stop={pause}
                guess={guess}
                answer={(id) => {
                  go(page + 1, auto);
                  setGuess(id);
                }}
              />
              {chapter === 'end' && <Finale recap={recap} profile={story.profile} restart={() => go(0)} />}
            </div>
          </div>
          {last > 0 && (
            <footer className="yr-footer">
              <button
                className="yr-music"
                type="button"
                aria-label={isPlaying ? 'Tạm dừng nhạc' : 'Phát nhạc'}
                onClick={() => (currentSong ? togglePlay() : listen(recap.songs[0]))}
              >
                <Cover src={selection.thumbnail} />
                <span>
                  <strong>{selection.title}</strong>
                  <small>
                    {streamError ||
                      (isLoading ? 'Đang tải…' : currentSong ? selection.artist : 'Nghe lại top bài hát')}
                  </small>
                </span>
                {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
              </button>
              <div className="yr-step" aria-live="polite">
                <span>{chapters[chapter]}</span> {page + 1} / {pages.length}
              </div>
              <div className="yr-nav">
                <button
                  className="yr-circle"
                  type="button"
                  aria-label="Phần trước"
                  disabled={!page}
                  onClick={() => go(page - 1)}
                >
                  <ArrowLeft size={20} />
                </button>
                {page < last && (
                  <button
                    className="yr-circle"
                    type="button"
                    aria-label={auto ? 'Tạm dừng trình chiếu' : 'Tự chuyển trang'}
                    title={auto ? 'Tạm dừng trình chiếu' : 'Tự chuyển trang'}
                    onClick={() => setMode(auto ? 'paused' : 'playing')}
                  >
                    {auto ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                  </button>
                )}
                <button
                  className="yr-circle"
                  type="button"
                  aria-label="Phần tiếp theo"
                  disabled={page === last}
                  onClick={() => go(page + 1)}
                >
                  <ArrowRight size={20} />
                </button>
              </div>
            </footer>
          )}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
