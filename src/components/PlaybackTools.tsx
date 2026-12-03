import { useEffect, useState } from 'react';
import { Moon, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const timerOptions = [15, 30, 45, 60, 90];
const crossfadeOptions = [0, 3, 5, 8, 12];

export function PlaybackTools({ onClose }: { onClose: () => void }) {
  const { settings, sleepTimer, updateSettings, setSleepTimer } = usePlayer();
  const [minutes, setMinutes] = useState('30');
  const [now, setNow] = useState(Date.now);
  const deadline = sleepTimer?.mode === 'time' ? sleepTimer.deadline : null;

  useEffect(() => {
    if (deadline === null) return;
    const updateClock = () => setNow(Date.now());
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  const seconds = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
  const timeLeft = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

  return (
    <section id="playback-tools" className="playback-tools glass-surface" aria-label="Tùy chọn phát">
      <div className="playback-tools-head">
        <h2>Tùy chọn phát</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng tùy chọn phát">
          <X size={18} />
        </button>
      </div>

      <fieldset>
        <legend>Tốc độ phát</legend>
        <div className="playback-tools-options">
          {rates.map((rate) => (
            <button
              key={rate}
              type="button"
              className={'chip-btn' + (settings.playbackRate === rate ? ' active' : '')}
              aria-pressed={settings.playbackRate === rate}
              onClick={() => updateSettings({ playbackRate: rate })}
            >
              {rate}×
            </button>
          ))}
        </div>
        <label className="playback-tools-check">
          <input
            type="checkbox"
            checked={settings.preservePitch}
            onChange={(event) => updateSettings({ preservePitch: event.target.checked })}
          />
          Giữ nguyên cao độ khi đổi tốc độ
        </label>
      </fieldset>

      <fieldset>
        <legend>Trộn âm khi chuyển bài</legend>
        <div className="playback-tools-options">
          {crossfadeOptions.map(seconds => (
            <button key={seconds} type="button" className={`chip-btn${settings.crossfadeSeconds === seconds ? ' active' : ''}`}
              aria-pressed={settings.crossfadeSeconds === seconds} onClick={() => updateSettings({ crossfadeSeconds: seconds })}>
              {seconds === 0 ? 'Tắt' : `${seconds} giây`}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Hẹn giờ tắt nhạc</legend>
        {sleepTimer && (
          <div className="playback-tools-status">
            <span><Moon size={16} /> {deadline === null ? 'Dừng khi hết bài' : timeLeft}</span>
            <button type="button" className="chip-btn" onClick={() => setSleepTimer(null)}>Hủy hẹn giờ</button>
          </div>
        )}
        <div className="playback-tools-options">
          {timerOptions.map((value) => (
            <button key={value} type="button" className="chip-btn" onClick={() => setSleepTimer(value)}>
              {value} phút
            </button>
          ))}
          <button type="button" className="chip-btn" onClick={() => setSleepTimer('track')}>
            Hết bài đang phát
          </button>
        </div>
        <form
          className="playback-tools-status"
          onSubmit={(event) => {
            event.preventDefault();
            setSleepTimer(Number(minutes));
          }}
        >
          <label>
            Số phút
            <input
              className="mochy-input"
              type="number"
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              min={1}
              max={180}
              required
            />
          </label>
          <button type="submit" className="chip-btn">Đặt giờ</button>
        </form>
      </fieldset>
    </section>
  );
}
