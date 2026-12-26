'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ChPlayer } from '@/types/challenge';
import { Trophy, ListChecks, Sliders, FolderPlus, BarChart3, User } from 'lucide-react';

interface PlayerContextType {
  players: ChPlayer[];
  activePlayerId: string;
  selectPlayer: (id: string) => void;
}

const PlayerContext = createContext<PlayerContextType>({
  players: [],
  activePlayerId: '',
  selectPlayer: () => {},
});

export function usePlayers() {
  return useContext(PlayerContext);
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [players, setPlayers] = useState<ChPlayer[]>([]);
  const [activePlayerId, setActivePlayerId] = useState<string>('');
  const [editingPlayers, setEditingPlayers] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);


    const fetchPlayers = useCallback(async () => {
    const { data, error } = await supabase.from('ch_players').select('*').order('sort_order');
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setErrorMsg(null);
    if (data) {
      setPlayers(data);
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ch_player_id') : null;
      if (saved && data.some((p) => p.id === saved)) {
        setActivePlayerId(saved);
      } else if (data.length > 0) {
        setActivePlayerId((prev) => prev || data[0].id);
      }
    }
  }, []);

  const handleInitPlayers = async () => {
    const { error } = await supabase.from('ch_players').insert([
      { name: 'Giocatore 1', color: '#ef4444', sort_order: 1 },
      { name: 'Giocatore 2', color: '#3b82f6', sort_order: 2 },
      { name: 'Giocatore 3', color: '#10b981', sort_order: 3 },
      { name: 'Giocatore 4', color: '#f59e0b', sort_order: 4 },
    ]);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    fetchPlayers();
  };


  useEffect(() => {
    fetchPlayers();
    const channel = supabase
      .channel('players-shell')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_players' }, fetchPlayers)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchPlayers]);

  const selectPlayer = (id: string) => {
    setActivePlayerId(id);
    localStorage.setItem('ch_player_id', id);
  };

  const handleUpdatePlayerName = async (id: string, name: string) => {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
    await supabase.from('ch_players').update({ name }).eq('id', id);
  };

  const navItems = [
    { href: '/', label: 'Live', icon: ListChecks },
    { href: '/setup', label: 'Challenge', icon: Sliders },
    { href: '/catalogo', label: 'Catalogo', icon: FolderPlus },
    { href: '/stats', label: 'Statistiche', icon: BarChart3 },
  ];

  return (
    <PlayerContext.Provider value={{ players, activePlayerId, selectPlayer }}>
      <div className="min-h-screen bg-slate-50 text-slate-800 pb-24">
        {/* HEADER CON SELEZIONE GIOCATORE */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 shadow-sm">
          <div className="max-w-2xl mx-auto space-y-3">
            <div className="flex items-center justify-between">
              <Link
                href="/"
                className="text-lg font-extrabold tracking-tight text-slate-900 flex items-center gap-2"
              >
                <span className="bg-indigo-600 text-white p-1.5 rounded-xl">
                  <Trophy className="w-4 h-4" />
                </span>
                Squad Challenge
              </Link>
              <button
                onClick={() => setEditingPlayers(!editingPlayers)}
                className="text-xs font-bold text-indigo-600 hover:bg-indigo-50 flex items-center gap-1 bg-slate-100 px-3 py-1.5 rounded-xl transition-colors"
              >
                <User className="w-3.5 h-3.5" />
                {editingPlayers ? 'Fatto' : 'Nomi'}
              </button>
            </div>

                        {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold p-2.5 rounded-xl">
                Errore giocatori: {errorMsg}
              </div>
            )}

            {players.length === 0 && !errorMsg ? (
              <button
                onClick={handleInitPlayers}
                className="w-full py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-200"
              >
                + Crea i 4 giocatori
              </button>
            ) : !editingPlayers ? (
              <div className="grid grid-cols-4 gap-2">
                {players.map((p) => {
                  const isSelected = p.id === activePlayerId;
                  return (
                    <button
                      key={p.id}
                      onClick={() => selectPlayer(p.id)}
                      className={`px-2 py-2 rounded-xl text-xs font-bold truncate transition-all border-2 ${
                        isSelected
                          ? 'text-white shadow-sm scale-[1.02]'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                      style={
                        isSelected
                          ? { backgroundColor: p.color, borderColor: p.color }
                          : undefined
                      }
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-3 rounded-2xl">
                {players.map((p) => (
                  <div key={p.id} className="flex items-center gap-2">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: p.color }}
                    />
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => handleUpdatePlayerName(p.id, e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                ))}
              </div>
            )}
            </div>
        </header>

        {/* CONTENUTO PAGINA */}
        <main className="max-w-2xl mx-auto px-4 pt-4">{children}</main>

        {/* BOTTOM NAVIGATION A 4 PAGINE */}
        <nav className="fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 shadow-sm">
          <div className="max-w-2xl mx-auto grid grid-cols-4">
            {navItems.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`py-3 flex flex-col items-center gap-1 text-xs font-bold transition-colors ${
                    active ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </PlayerContext.Provider>
  );
}
