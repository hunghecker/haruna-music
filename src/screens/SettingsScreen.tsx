import { saveFile } from '../services/shareFile';
import { apiFetch } from '../services/apiUrl';
import React, { useRef, useState } from 'react';
import { ChevronLeft, CheckCircle2, Download, ExternalLink, Server, Upload } from 'lucide-react';
import { HarunaLogo } from '../components/MochyIcons';
import { usePlayer } from '../context/PlayerContext';
import { exportLibraryBackup, importLibraryBackup } from '../services/storage';
import type { GlassBlurLevel } from '../types/music';

export const SettingsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { settings, updateSettings } = usePlayer();
  const [healthStatus, setHealthStatus] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const testApi = async () => {
    setHealthStatus('Checking /api/health.php...');
    try {
      const res = await apiFetch('/api/health.php');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setHealthStatus(`Connected (${json.service}, ${json.php ? `PHP ${json.php}` : `Node ${json.node}`})`);
    } catch (err) {
      setHealthStatus(`Error: ${String(err)}`);
    }
  };

  const handleExport = async () => {
    const name = 'haruna-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    try {
      await saveFile(new File([exportLibraryBackup()], name, { type: 'application/json' }));
      setBackupMsg(null);
    } catch {
      setBackupMsg('Chưa lưu bản sao lưu.');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = importLibraryBackup(text);
    setBackupMsg(ok ? 'Backup restored! Reload page to apply all lists.' : 'Invalid backup file.');
    e.target.value = '';
  };

  return (
    <div className="screen">
      <header className="screen-header">
        <div className="brand-row">
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Về hồ sơ Haruna">
            <ChevronLeft size={24} />
          </button>
          <h1 className="screen-title">Cài đặt</h1>
        </div>
      </header>

      <section className="settings-card glass-surface">
        <h2 className="settings-group-title">Profile & Appearance</h2>
        <div className="setting-row">
          <span>Giao diện</span>
          <div className="segmented" role="group" aria-label="Giao diện">
            <button type="button" aria-pressed={settings.theme !== 'light'}
              className={settings.theme !== 'light' ? 'active' : ''}
              onClick={() => updateSettings({ theme: 'dark' })}>Tối</button>
            <button type="button" aria-pressed={settings.theme === 'light'}
              className={settings.theme === 'light' ? 'active' : ''}
              onClick={() => updateSettings({ theme: 'light' })}>Sáng</button>
          </div>
        </div>
        <div className="setting-row">
          <label>Display Name</label>
          <input
            type="text"
            className="mochy-input"
            value={settings.username}
            onChange={(e) => updateSettings({ username: e.target.value })}
          />
        </div>
        <div className="setting-row">
          <label>Glass Blur Intensity</label>
          <div className="segmented">
            {(['off', 'low', 'high'] as GlassBlurLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={settings.glassBlur === lvl ? 'active' : ''}
                onClick={() => updateSettings({ glassBlur: lvl })}
              >
                {lvl.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-card glass-surface">
        <h2 className="settings-group-title">Playback & Region</h2>
        <div className="setting-row">
          <label>Auto-Queue Radio</label>
          <input
            type="checkbox"
            checked={settings.autoQueue}
            onChange={(e) => updateSettings({ autoQueue: e.target.checked })}
          />
        </div>
        <div className="setting-row">
          <label>Music Region (GL)</label>
          <select
            className="mochy-select"
            value={settings.gl}
            onChange={(e) => updateSettings({ gl: e.target.value })}
          >
            <option value="VN">Vietnam (VN)</option>
            <option value="US">United States (US)</option>
            <option value="JP">Japan (JP)</option>
            <option value="KR">South Korea (KR)</option>
            <option value="GB">United Kingdom (GB)</option>
          </select>
        </div>
      </section>

      <section className="settings-card glass-surface">
        <h2 className="settings-group-title">Máy chủ & phát nhạc</h2>
        {!['vercel', 'desktop'].includes(import.meta.env.MODE) && <div className="setting-row">
          <label>Optional Piped Fallback URL</label>
          <input
            type="url"
            className="mochy-input"
            placeholder="https://pipedapi.kavin.rocks"
            value={settings.pipedFallback}
            onChange={(e) => updateSettings({ pipedFallback: e.target.value })}
          />
        </div>}
        <div className="setting-actions">
          <button type="button" className="pill-btn" onClick={testApi}>
            <Server size={16} /> Test API Proxy
          </button>
          {healthStatus && (
            <span className="status-text">
              <CheckCircle2 size={14} /> {healthStatus}
            </span>
          )}
        </div>
      </section>

      <section className="settings-card glass-surface">
        <h2 className="settings-group-title">Backup & Restore</h2>
        <p className="status-text">Bản sao lưu gồm cả lịch sử nghe theo tháng của Recap.</p>
        <input ref={importRef} type="file" accept="application/json" hidden onChange={handleImport} />
        <div className="setting-actions">
          <button type="button" className="pill-btn" onClick={handleExport}>
            <Download size={16} /> Export Library
          </button>
          <button type="button" className="pill-btn" onClick={() => importRef.current?.click()}>
            <Upload size={16} /> Import Backup
          </button>
        </div>
        {backupMsg && <p className="status-text">{backupMsg}</p>}
      </section>

      <section className="settings-card glass-surface about-card">
        <div className="brand-row">
          <HarunaLogo size={32} />
          <div>
            <h2 className="settings-group-title" style={{ marginBottom: 2 }}>
              Haruna Music
            </h2>
            <div className="song-sub">Mã nguồn mở · GPL-3.0</div>
          </div>
        </div>
        <p className="about-text">
          Started life as a web port of <strong>Mochy Music</strong> by <strong>realidkroo</strong>,
          keeping its dark glass aesthetic and music-first experience. Built on top of the work of
          Mochy Music, ViviMusic, Metrolist, InnerTube, and LrcLib.
        </p>
        <a
          href="https://github.com/hunghecker/haruna-music"
          target="_blank"
          rel="noopener noreferrer"
          className="pill-btn"
          style={{ width: 'fit-content' }}
        >
          <ExternalLink size={15} /> Mã nguồn Haruna Music
        </a>
        <a
          href="https://github.com/realidkroo/mochy-music"
          target="_blank"
          rel="noopener noreferrer"
          className="pill-btn"
          style={{ width: 'fit-content' }}
        >
          <ExternalLink size={15} /> Original Mochy Music on GitHub
        </a>
      </section>
    </div>
  );
};
