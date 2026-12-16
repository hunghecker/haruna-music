import { UpdateNotice } from './components/UpdateNotice';
import { RecommendedSongs } from './components/RecommendedSongs';
import React, { useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { ContextMenu } from './components/ContextMenu';
import { FullPlayer } from './components/FullPlayer';
import { MiniPlayer } from './components/MiniPlayer';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { DetailScreen } from './screens/DetailScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { MochyScreen } from './screens/MochyScreen';
import { SearchScreen } from './screens/SearchScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SpotifyChartScreen } from './screens/SpotifyChartScreen';
import { SPOTIFY_VIETNAM_CHART } from './services/albumImport';
import type { NavTab, Song } from './types/music';

const MochyShell: React.FC = () => {
  const { currentSong, settings, embeddedPlayback } = usePlayer();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [browseStack, setBrowseStack] = useState<string[]>([]);
  const [menuSong, setMenuSong] = useState<Song | null>(null);

  const currentBrowseId = browseStack[browseStack.length - 1] || null;
  const playerClass = import.meta.env.MODE === 'mobile' ? ' has-mini-player' : ' has-mini-player has-lyric-island';

  const openBrowse = (browseId: string) => {
    setBrowseStack((prev) => [...prev, browseId]);
  };

  const handleTabSelect = (tab: NavTab) => {
    setBrowseStack([]);
    setActiveTab(tab);
  };

  return (
    <div className={`mochy-app blur-${settings.glassBlur}`} data-theme={settings.theme === 'light' ? 'light' : 'dark'}>
      <main className={`mochy-main${currentSong ? playerClass : ''}`}>
        {(import.meta.env.MODE === 'desktop' || import.meta.env.MODE === 'mobile') &&
          <UpdateNotice settings={activeTab === 'settings' && !currentBrowseId} />}
        {currentBrowseId === SPOTIFY_VIETNAM_CHART ? (
          <SpotifyChartScreen onBack={() => setBrowseStack(prev => prev.slice(0, -1))} onOpenMenu={setMenuSong} />
        ) : currentBrowseId ? (
          <DetailScreen
            browseId={currentBrowseId}
            onBack={() => setBrowseStack((prev) => prev.slice(0, -1))}
            onOpenBrowse={openBrowse}
            onOpenMenu={setMenuSong}
          />
        ) : (
          <>
            {activeTab === 'home' && <><HomeScreen onOpenBrowse={openBrowse} onOpenMenu={setMenuSong} /><div className="home-related"><RecommendedSongs /></div></>}
            {activeTab === 'search' && <SearchScreen onOpenBrowse={openBrowse} onOpenMenu={setMenuSong} />}
            {activeTab === 'library' && <LibraryScreen onOpenMenu={setMenuSong} />}
            {activeTab === 'mochy' && <MochyScreen onExplore={() => handleTabSelect('search')} onOpenSettings={() => setActiveTab('settings')} />}
            {activeTab === 'settings' && <SettingsScreen onBack={() => setActiveTab('mochy')} />}
          </>
        )}
      </main>

      <div className="floating-dock">
        <MiniPlayer />
        <BottomNav activeTab={activeTab === 'settings' ? 'mochy' : activeTab} onSelect={handleTabSelect} />
      </div>

      <FullPlayer />
      {embeddedPlayback}
      <ContextMenu
        song={menuSong}
        onClose={() => setMenuSong(null)}
        onNavigateBrowse={(id) => openBrowse(id)}
      />
    </div>
  );
};

export const App: React.FC = () => (
  <PlayerProvider>
    <MochyShell />
  </PlayerProvider>
);

export default App;
