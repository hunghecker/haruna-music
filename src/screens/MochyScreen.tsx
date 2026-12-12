import { version } from '../../package.json';
import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Settings as SettingsIcon, CalendarDays } from 'lucide-react';
import { ArtworkThumb, HarunaLogo } from '../components/MochyIcons';
import { useListeningStats, usePlayer } from '../context/PlayerContext';
import { YearRecap } from './YearRecap';

interface MochyScreenProps {
  onOpenSettings: () => void;
}

export const MochyScreen: React.FC<MochyScreenProps> = ({ onOpenSettings }) => {
  const { settings, updateSettings, history, playSong } = usePlayer();
  const stats = useListeningStats();
  const [showStats, setShowStats] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(settings.username);

  const totalMinutes = Math.floor(stats.totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  const joinedDate = new Date(stats.joinedAt);
  const joinedLabel = `tham gia vào ${joinedDate.getDate()} tháng ${joinedDate.getMonth() + 1}`;
  const avatarChar = (settings.username || 'H').trim().charAt(0).toUpperCase();

  const saveName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed) updateSettings({ username: trimmed });
    setEditingName(false);
  };

  if (showRecap) return <YearRecap onBack={() => setShowRecap(false)} />;

  const recapButton = (
    <button type="button" className="mochy-stat-card recap-entry" onClick={() => setShowRecap(true)}>
      <CalendarDays size={22} /> <span>Recap năm</span> <ChevronRight size={18} />
    </button>
  );

  if (showStats) {
    return (
      <div key="stats" className="screen mochy-profile-screen">
        <header className="screen-header">
          <button type="button" className="icon-btn" onClick={() => setShowStats(false)} aria-label="Back">
            <ChevronLeft size={22} />
          </button>
          <span className="header-kicker">Thống kê</span>
          <button type="button" className="icon-btn" onClick={onOpenSettings} aria-label="Settings">
            <SettingsIcon size={18} />
          </button>
        </header>

        <div className="stats-hero">
          <div className="profile-avatar-lg">{avatarChar}</div>
          <h1 className="stats-username">{settings.username}</h1>
          <div className="stats-uid">PROFILE {stats.userId}</div>
          <button
            type="button"
            className="pill-btn subtle"
            onClick={() => {
              setNameDraft(settings.username);
              setEditingName(true);
            }}
          >
            Chỉnh sửa hồ sơ
          </button>
        </div>

        {editingName && (
          <div className="mochy-card edit-name-box">
            <input
              type="text"
              className="text-input"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Tên của bạn"
            />
            <button type="button" className="pill-btn primary" onClick={saveName}>
              Lưu
            </button>
          </div>
        )}

        <div className="stats-summary-card">
          <div className="stats-card-head">
            <span className="stats-card-title">Tổng lượt nghe</span>
            <span className="stats-badge">ALL TIME</span>
          </div>
          <div className="stats-numbers">
            <div>
              <span className="stats-big">{stats.totalPlays}</span>
              <span className="stats-unit">Bài</span>
            </div>
            <div>
              <span className="stats-big">{totalMinutes}</span>
              <span className="stats-unit">Phút</span>
            </div>
          </div>
        </div>

        {recapButton}

        {history.length > 0 && (
          <section className="home-section">
            <h2 className="section-title">Đang nghe</h2>
            <div className="cards-row">
              {history.slice(0, 12).map((song) => (
                <div key={song.id} className="media-card" onClick={() => playSong(song, history)}>
                  <ArtworkThumb src={song.thumbnail} alt={song.title} size={136} rounded="14px" />
                  <div className="card-title">{song.title}</div>
                  <div className="card-sub">{song.artist}</div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="screen mochy-profile-screen">
      <div className="mochy-top-logo">
        <HarunaLogo size={30} />
        <button type="button" className="icon-btn" onClick={onOpenSettings} aria-label="Settings">
          <SettingsIcon size={18} />
        </button>
      </div>

      <h1 className="mochy-hello">Chào bạn, {settings.username}!</h1>

      <div className="mochy-id-card">
        <div className="id-card-top">
          <span>HỒ SƠ {stats.userId}</span>
          <button
            type="button"
            className="id-edit-btn"
            onClick={() => {
              setNameDraft(settings.username);
              setEditingName((v) => !v);
            }}
            aria-label="Edit profile"
          >
            <Pencil size={13} />
          </button>
        </div>
        <div className="id-card-body">
          <div className="profile-avatar-md">{avatarChar}</div>
          <div className="id-card-info">
            <div className="id-card-label">THẺ CỦA</div>
            <div className="id-card-name">
              {settings.username}
              <Pencil
                size={13}
                className="inline-pencil"
                onClick={() => {
                  setNameDraft(settings.username);
                  setEditingName((v) => !v);
                }}
              />
            </div>
            <div className="id-card-joined">{joinedLabel}</div>
          </div>
        </div>
        <div className="id-card-watermark">HARUNA</div>
      </div>

      {editingName && (
        <div className="mochy-card edit-name-box">
          <input
            type="text"
            className="text-input"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Nhập tên của bạn"
          />
          <button type="button" className="pill-btn primary" onClick={saveName}>
            Lưu
          </button>
        </div>
      )}

      <div className="mochy-stat-card" onClick={() => setShowStats(true)}>
        <div className="stat-time-row">
          <div className="stat-time-big">
            <span>{hours}</span>
            <small>h</small>
            <span className="stat-sep">|</span>
            <span>{mins}</span>
            <small>m</small>
          </div>
          <div className="stat-time-label">Tổng thời gian nghe</div>
        </div>
        <div className="stat-card-footer">
          <span>Xem thống kê</span>
          <ChevronRight size={16} />
        </div>
      </div>

      {recapButton}

      <div className="mochy-version-card">
        <div className="version-title">Phiên bản & thông tin ứng dụng</div>
        <div className="version-row">
          <span className="version-num">{version}</span>
          <button type="button" className="pill-btn subtle" onClick={onOpenSettings}>
            Giới thiệu & Cài đặt
          </button>
        </div>
      </div>
    </div>
  );
};
