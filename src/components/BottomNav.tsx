import React from 'react';
import { Home, Library, Search } from 'lucide-react';
import type { NavTab } from '../types/music';
import { HarunaLogo } from './MochyIcons';

interface BottomNavProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelect }) => {
  const items: Array<{ id: NavTab; label: string }> = [
    { id: 'home', label: 'Trang chủ' },
    { id: 'search', label: 'Tìm kiếm' },
    { id: 'library', label: 'Thư viện' },
    { id: 'mochy', label: 'Haruna' },
  ];

  return (
    <nav className="bottom-nav glass-pill" aria-label="Điều hướng chính"
      style={{ '--selected': items.findIndex(item => item.id === activeTab) } as React.CSSProperties}>
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelect(item.id)}
          >
            {item.id === 'home' && <Home size={21} strokeWidth={active ? 2.4 : 1.8} />}
            {item.id === 'search' && <Search size={21} strokeWidth={active ? 2.4 : 1.8} />}
            {item.id === 'library' && <Library size={21} strokeWidth={active ? 2.4 : 1.8} />}
            {item.id === 'mochy' && <HarunaLogo size={22} />}
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
