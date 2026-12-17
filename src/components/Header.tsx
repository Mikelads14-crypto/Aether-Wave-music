import React from 'react';
import { useMusic } from '../context/MusicContext';
import { Radio, PlusCircle, ShieldAlert, Sparkles, LogIn, LogOut, CheckCircle2, Video } from 'lucide-react';

interface HeaderProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  onOpenPublish: () => void;
}

export const Header: React.FC<HeaderProps> = ({ currentTab, setCurrentTab, onOpenPublish }) => {
  const { 
    user, 
    signInWithGoogle, 
    logout, 
    isExplicitFilterClean, 
    setIsExplicitFilterClean 
  } = useMusic();

  const navLinks = [
    { id: 'explore', label: 'Explore' },
    { id: 'waves', label: 'Waves (Shorts)' },
    { id: 'charts', label: 'Charts' },
    { id: 'audiomod', label: 'AudioMod' },
    { id: 'playlists', label: 'Playlists' },
    { id: 'analytics', label: 'Analytics' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-neutral-950/90 backdrop-blur-md border-b border-neutral-800/80 px-4 sm:px-6 py-3.5 transition-colors">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-6 sm:gap-8">
        {/* Zone 1: Brand Wordmark (Single text element in display face) */}
        <div 
          onClick={() => setCurrentTab('explore')}
          className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0 group"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 group-hover:shadow-cyan-500/40 transition-shadow">
            <Radio className="w-4 h-4 text-white" />
          </div>
          <span className="text-xl font-bold tracking-tight text-white group-hover:text-cyan-400 transition-colors">
            AetherWave
          </span>
          <span className="text-[11px] font-mono uppercase px-1.5 py-0.5 rounded bg-neutral-800 text-cyan-400 border border-neutral-700/60 ml-1 hidden sm:inline-block">
            AI Music
          </span>
        </div>

        {/* Zone 2: Concise Single-line Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-neutral-400">
          {navLinks.map((link) => (
            <button
              key={link.id}
              onClick={() => setCurrentTab(link.id)}
              className={`whitespace-nowrap shrink-0 transition-colors relative py-1 hover:text-white ${
                currentTab === link.id ? 'text-cyan-400 font-semibold' : ''
              }`}
            >
              {link.label}
              {currentTab === link.id && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-400 to-violet-500 rounded-full" />
              )}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 Primary Action + Google Auth Lockup */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Explicit Content Filter Toggle */}
          <button
            onClick={() => setIsExplicitFilterClean(!isExplicitFilterClean)}
            title={isExplicitFilterClean ? "Clean filter active: Explicit music hidden" : "Allow explicit music (badge shown)"}
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-mono transition-colors border ${
              isExplicitFilterClean
                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-400'
                : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-700'
            }`}
          >
            <span className="font-bold text-[10px] bg-red-600 text-white px-1 py-0.2 rounded font-sans leading-none">
              E
            </span>
            <span className="hidden sm:inline">
              {isExplicitFilterClean ? 'Clean' : 'Explicit On'}
            </span>
          </button>

          {/* Publish CTA */}
          <button
            onClick={onOpenPublish}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 rounded-lg shadow-md shadow-cyan-600/20 hover:shadow-cyan-600/35 transition-all whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Drop Music</span>
          </button>

          {/* User Profile / Logout */}
          {user && (
            <div className="flex items-center gap-2 pl-2 border-l border-neutral-800">
              <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-800 border border-neutral-700 flex items-center justify-center">
                {user.photoURL ? (
                  <img src={user.photoURL} alt={user.displayName || 'Creator'} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs font-bold text-cyan-400">
                    {(user.displayName || user.email || 'A')[0].toUpperCase()}
                  </span>
                )}
              </div>
              <button
                onClick={logout}
                title="Sign out"
                className="p-1.5 text-neutral-400 hover:text-red-400 rounded-md hover:bg-neutral-800 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Sub-Navigation Bar */}
      <div className="flex lg:hidden items-center gap-2 pt-2.5 overflow-x-auto custom-scrollbar">
        {navLinks.map((link) => (
          <button
            key={link.id}
            onClick={() => setCurrentTab(link.id)}
            className={`whitespace-nowrap px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              currentTab === link.id
                ? 'bg-neutral-800 text-cyan-400 font-semibold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            {link.label}
          </button>
        ))}
      </div>
    </header>
  );
};
