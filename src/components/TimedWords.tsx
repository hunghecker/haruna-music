import React, { useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import type { LyricLine } from '../types/music';

export function TimedWords({ line, time, offset, followActiveWord = false }: {
  line: LyricLine; time: number; offset: number; followActiveWord?: boolean;
}) {
  const { isPlaying, getPlaybackTime, isPlayerOpen } = usePlayer();
  const container = useRef<HTMLSpanElement>(null);
  const pausedTime = isPlaying ? undefined : time;
  useEffect(() => {
    const node = container.current;
    const spans = node?.querySelectorAll<HTMLElement>('.timed-word');
    if (!node || !spans || !line.words || (!followActiveWord && !isPlayerOpen)) return;
    const words = line.words;
    let frame = 0;
    let nextPaint = 0;
    let visible = false;
    const lastProgress: number[] = [];
    let followedWord = -1;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function paint(timestamp: number) {
      frame = 0;
      if (!visible || document.hidden) return;
      if (isPlaying) frame = requestAnimationFrame(paint);
      if (import.meta.env.MODE === 'desktop' && timestamp < nextPaint) return;
      nextPaint = timestamp + 30;
      const position = getPlaybackTime() - offset / 1000;
      words.forEach((word, i) => {
        const progress = Math.max(0, Math.min(1, (position - word.start) / (word.end - word.start)));
        if (progress === lastProgress[i]) return;
        lastProgress[i] = progress;
        const element = spans![i];
        element.style.setProperty('--lyric-progress', progress * 100 + '%');
        element.toggleAttribute('data-singing', position >= word.start && position < word.end);
        if (followActiveWord && position >= word.start && position < word.end && followedWord !== i) {
          followedWord = i;
          const viewport = container.current?.closest<HTMLElement>('.island-lyric');
          if (viewport) {
            const left = element.getBoundingClientRect().left - viewport.getBoundingClientRect().left + viewport.scrollLeft;
            viewport.scrollTo({ left: Math.max(0, left - viewport.clientWidth * 0.25), behavior: reducedMotion ? 'instant' : 'smooth' });
          }
        }
      });
    }
    const syncVisibility = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      nextPaint = 0;
      if (visible && !document.hidden) paint(performance.now());
    };
    const observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      syncVisibility();
    });
    observer.observe(node);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      cancelAnimationFrame(frame);
    };
  }, [line, offset, isPlaying, getPlaybackTime, pausedTime, followActiveWord, isPlayerOpen]);
  let cursor = 0;
  return <span ref={container}>{line.words?.map(word => {
    const gap = line.text.slice(cursor, word.from);
    cursor = word.to;
    return <React.Fragment key={word.from}>{gap}<span className="timed-word lyric-sweep">{line.text.slice(word.from, word.to)}</span></React.Fragment>;
  })}{line.text.slice(cursor)}</span>;
}
