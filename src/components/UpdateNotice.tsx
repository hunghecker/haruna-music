import { useCallback, useEffect, useRef, useState } from 'react';
import { version } from '../../package.json';
import { latestRelease, newerRelease, releaseUrl } from '../services/updates';

const checkInterval = 6 * 60 * 60_000;
const reminder = 'haruna-update-later';

export function UpdateNotice({ settings }: { settings: boolean }) {
  const [tag, setTag] = useState('');
  const [status, setStatus] = useState('');
  const [checking, setChecking] = useState(false);
  const busy = useRef(false);
  const check = useCallback(async (manual: boolean) => {
    if (busy.current || (!manual && document.hidden)) return;
    busy.current = true;
    setChecking(true);
    setStatus('');
    try {
      const latest = await latestRelease();
      if (!newerRelease(version, latest)) {
        setTag('');
        if (manual) setStatus('Bạn đang dùng bản mới nhất.');
        return;
      }
      if (!manual) {
        try {
          const saved = JSON.parse(localStorage.getItem(reminder) || 'null');
          if (saved?.tag === latest && saved.until > Date.now()) return;
        } catch { /* Storage may be unavailable. */ }
      }
      setTag(latest);
    } catch {
      if (manual) setStatus('Chưa kiểm tra được phiên bản. Hãy thử lại sau.');
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let last = 0;
    const refresh = () => {
      if (document.hidden || Date.now() - last < checkInterval) return;
      last = Date.now();
      void check(false);
    };
    const start = window.setTimeout(refresh, 5000);
    const timer = window.setInterval(refresh, checkInterval);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [check]);

  if (!tag && !settings) return null;
  return (
    <aside className="settings-card glass-surface" style={{ marginBottom: 16 }} aria-live="polite">
      <div className="setting-actions">
        {tag ? <>
          <strong>Đã có Haruna Music {tag}</strong>
          <a className="pill-btn primary" href={releaseUrl(tag)} target="_blank" rel="noopener noreferrer">Xem bản mới</a>
          <button className="pill-btn" type="button" onClick={() => {
            try {
              localStorage.setItem(reminder, JSON.stringify({ tag, until: Date.now() + 24 * 60 * 60_000 }));
            } catch { /* Dismiss for this session. */ }
            setTag('');
          }}>Để sau</button>
        </> : <>
          <span>Haruna Music {version}</span>
          <button className="pill-btn" type="button" disabled={checking} onClick={() => void check(true)}>
            {checking ? 'Đang kiểm tra…' : 'Kiểm tra cập nhật'}
          </button>
          {status && <span className="status-text">{status}</span>}
        </>}
      </div>
    </aside>
  );
}
