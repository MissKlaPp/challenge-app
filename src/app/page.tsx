'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { supabase } from '@/src/lib/supabase';
import {
  ChCatalogItem,
  ChLog,
  ChPlayer,
  ChSession,
  ChTask,
  UnitType,
} from '@/src/types/challenge';
import {
  Plus,
  Play,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Pencil,
  Check,
  X,
  Trophy,
  ListChecks,
  Sliders,
  Clock,
  User,
} from 'lucide-react';

const UNIT_LABELS: Record<UnitType, string> = {
  rep: 'rep',
  km: 'km',
  kg: 'kg',
  pezzi: 'pezzi',
};

const QUICK_BUTTONS = [1, 5, 10, 50, 100];

function formatDuration(ms: number) {
  if (ms < 0) ms = 0;
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

function formatNum(n: number) {
  return Number.isInteger(n) ? n.toString() : Number(n.toFixed(2)).toString();
}

export default function ChallengeApp() {
  const [tab, setTab] = useState<'live' | 'setup' | 'stats'>('live');

  // Dati dal DB
  const [session, setSession] = useState<ChSession | null>(null);
  const [players, setPlayers] = useState<ChPlayer[]>([]);
  const [catalog, setCatalog] = useState<ChCatalogItem[]>([]);
  const [tasks, setTasks] = useState<ChTask[]>([]);
  const [logs, setLogs] = useState<ChLog[]>([]);
  const [loading, setLoading] = useState(true);

  // Giocatore selezionato su questo dispositivo
  const [activePlayerId, setActivePlayerId] = useState<string>('');
  const [editingPlayers, setEditingPlayers] = useState(false);

  // Timer locale sincronizzato con session.started_at
  const [now, setNow] = useState(Date.now());

  // Pannello inserimento rapido (+ accanto a ogni sfida)
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState<string>('');
  const [submittingLog, setSubmittingLog] = useState(false);

  // Form nuovo elemento nel catalogo
  const [newCatName, setNewCatName] = useState('');
  const [newCatUnit, setNewCatUnit] = useState<UnitType>('rep');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatUnit, setEditCatUnit] = useState<UnitType>('rep');

  // Caricamento iniziale
  const fetchAll = useCallback(async () => {
    const [sRes, pRes, cRes, tRes, lRes] = await Promise.all([
      supabase.from('ch_session').select('*').eq('id', 1).single(),
      supabase.from('ch_players').select('*').order('sort_order'),
      supabase.from('ch_catalog').select('*').order('created_at'),
      supabase.from('ch_tasks').select('*').order('created_at'),
      supabase.from('ch_logs').select('*').order('created_at', { ascending: false }),
    ]);

    if (sRes.data) setSession(sRes.data);
    if (pRes.data) {
      setPlayers(pRes.data);
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ch_player_id') : null;
      if (saved && pRes.data.some((p) => p.id === saved)) {
        setActivePlayerId(saved);
      } else if (pRes.data.length > 0) {
        setActivePlayerId(pRes.data[0].id);
      }
    }
    if (cRes.data) setCatalog(cRes.data);
    if (tRes.data) setTasks(tRes.data);
    if (lRes.data) setLogs(lRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();

    // Sottoscrizione Realtime su tutte le tabelle
    const channel = supabase
      .channel('challenge-all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_session' }, fetchAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_players' }, fetchAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_catalog' }, fetchAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_tasks' }, fetchAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_logs' }, fetchAll)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchAll]);

  // Tick timer ogni secondo
  useEffect(() => {
    if (!session?.started_at) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [session?.started_at]);

  // Selezione giocatore
  const selectPlayer = (id: string) => {
    setActivePlayerId(id);
    localStorage.setItem('ch_player_id', id);
  };

  // Mappa totali per task
  const taskTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of logs) {
      map[l.task_id] = (map[l.task_id] || 0) + Number(l.amount);
    }
    return map;
  }, [logs]);

  const playerMap = useMemo(() => {
    const map: Record<string, ChPlayer> = {};
    players.forEach((p) => (map[p.id] = p));
    return map;
  }, [players]);

  const taskMap = useMemo(() => {
    const map: Record<string, ChTask> = {};
    tasks.forEach((t) => (map[t.id] = t));
    return map;
  }, [tasks]);

  // --- AZIONI TIMER ---
  const handleStart = async () => {
    await supabase
      .from('ch_session')
      .update({ started_at: new Date().toISOString() })
      .eq('id', 1);
  };

  const handleReset = async () => {
    if (!confirm('Vuoi azzerare il timer e tutti i progressi registrati? Le sfide selezionate resteranno salvate.')) {
      return;
    }
    await supabase.from('ch_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabase.from('ch_session').update({ started_at: null }).eq('id', 1);
  };

  // --- AZIONI LIVE (INSERIMENTO LOG) ---
  const handleQuickAdd = (val: number) => {
    const current = parseFloat(draftValue.replace(',', '.')) || 0;
    setDraftValue(formatNum(current + val));
  };

  const handleConfirmLog = async (taskId: string) => {
    const numericVal = parseFloat(draftValue.replace(',', '.'));
    if (isNaN(numericVal) || numericVal <= 0 || !activePlayerId) return;

    setSubmittingLog(true);
    await supabase.from('ch_logs').insert({
      task_id: taskId,
      player_id: activePlayerId,
      amount: numericVal,
    });
    setDraftValue('');
    setOpenTaskId(null);
    setSubmittingLog(false);
  };

  const handleDeleteLog = async (logId: string) => {
    if (!confirm('Eliminare questa voce dal log?')) return;
    await supabase.from('ch_logs').delete().eq('id', logId);
  };

  // --- AZIONI GIOCATORI ---
  const handleUpdatePlayerName = async (id: string, name: string) => {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
    await supabase.from('ch_players').update({ name }).eq('id', id);
  };

  // --- AZIONI CATALOGO & CHALLENGE ---
  const handleCreateCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    await supabase.from('ch_catalog').insert({
      name: newCatName.trim(),
      unit: newCatUnit,
    });
    setNewCatName('');
  };

  const handleSaveCatalogEdit = async (id: string) => {
    if (!editCatName.trim()) return;
    await supabase
      .from('ch_catalog')
      .update({ name: editCatName.trim(), unit: editCatUnit })
      .eq('id', id);
    // Aggiorna anche eventuali task già attive con questo catalog_id
    await supabase
      .from('ch_tasks')
      .update({ name: editCatName.trim(), unit: editCatUnit })
      .eq('catalog_id', id);
    setEditingCatId(null);
  };

  const handleDeleteCatalog = async (id: string) => {
    if (!confirm('Rimuovere questa sfida dal catalogo?')) return;
    await supabase.from('ch_catalog').delete().eq('id', id);
  };

  const handleAddTaskToChallenge = async (item: ChCatalogItem) => {
    const defaultTarget = item.unit === 'km' ? 10 : item.unit === 'kg' ? 10000 : item.unit === 'pezzi' ? 4 : 100;
    await supabase.from('ch_tasks').insert({
      catalog_id: item.id,
      name: item.name,
      unit: item.unit,
      target: defaultTarget,
    });
  };

  const handleUpdateTaskTarget = async (id: string, value: string) => {
    const num = parseFloat(value.replace(',', '.'));
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, target: isNaN(num) ? 0 : num } : t)));
    if (!isNaN(num) && num >= 0) {
      await supabase.from('ch_tasks').update({ target: num }).eq('id', id);
    }
  };

  const handleRemoveTask = async (id: string) => {
    await supabase.from('ch_tasks').delete().eq('id', id);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
        Caricamento challenge...
      </div>
    );
  }

  const elapsedMs = session?.started_at ? now - new Date(session.started_at).getTime() : 0;
  const completedCount = tasks.filter((t) => (taskTotals[t.id] || 0) >= Number(t.target)).length;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-24">
      {/* HEADER & SELEZIONE GIOCATORE */}
      <header className="sticky top-0 z-20 bg-zinc-950/90 backdrop-blur border-b border-zinc-800 px-4 py-3">
        <div className="max-w-2xl mx-auto space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-bold tracking-tight flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              Squad Challenge
            </h1>
            <button
              onClick={() => setEditingPlayers(!editingPlayers)}
              className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 bg-zinc-900 px-2.5 py-1.5 rounded-lg border border-zinc-800"
            >
              <User className="w-3.5 h-3.5" />
              {editingPlayers ? 'Chiudi nomi' : 'Modifica nomi'}
            </button>
          </div>

          {/* Selettore rapido 4 giocatori */}
          {!editingPlayers ? (
            <div className="grid grid-cols-4 gap-2">
              {players.map((p) => {
                const isSelected = p.id === activePlayerId;
                return (
                  <button
                    key={p.id}
                    onClick={() => selectPlayer(p.id)}
                    className={`px-2 py-1.5 rounded-xl text-xs font-semibold truncate transition-all border ${
                      isSelected
                        ? 'text-white scale-[1.02] shadow-lg'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700'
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
            <div className="grid grid-cols-2 gap-2 bg-zinc-900 p-3 rounded-xl border border-zinc-800">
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
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-sm text-white"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        {/* ================= TAB LIVE ================= */}
        {tab === 'live' && (
          <>
            {/* Barra Timer & Reset */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-zinc-400 uppercase tracking-wider flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Tempo trascorso
                </div>
                <div className="text-2xl font-mono font-bold text-white">
                  {session?.started_at ? formatDuration(elapsedMs) : '00:00:00'}
                </div>
                <div className="text-xs text-zinc-500">
                  Completate: {completedCount}/{tasks.length}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!session?.started_at && (
                  <button
                    onClick={handleStart}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-4 py-2.5 rounded-xl flex items-center gap-1.5 text-sm"
                  >
                    <Play className="w-4 h-4 fill-current" /> Avvia
                  </button>
                )}
                <button
                  onClick={handleReset}
                  className="bg-zinc-800 hover:bg-red-950 hover:text-red-400 text-zinc-300 font-semibold px-3 py-2.5 rounded-xl flex items-center gap-1.5 text-sm border border-zinc-700"
                  title="Resetta timer e progressi"
                >
                  <RotateCcw className="w-4 h-4" /> Reset
                </button>
              </div>
            </div>

            {/* Lista Sfide Live */}
            {tasks.length === 0 ? (
              <div className="text-center py-12 bg-zinc-900/50 rounded-2xl border border-dashed border-zinc-800 space-y-2">
                <p className="text-zinc-400 text-sm">Nessuna sfida attiva nella challenge.</p>
                <button
                  onClick={() => setTab('setup')}
                  className="text-amber-400 text-sm font-semibold underline"
                >
                  Vai a Setup per aggiungere le sfide
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {tasks.map((task) => {
                  const current = taskTotals[task.id] || 0;
                  const target = Number(task.target) || 1;
                  const pct = Math.min(100, Math.round((current / target) * 100));
                  const isDone = current >= target;
                  const isOpen = openTaskId === task.id;

                  return (
                    <div
                      key={task.id}
                      className={`rounded-2xl border p-4 transition-colors ${
                        isDone
                          ? 'bg-emerald-950/40 border-emerald-500/50'
                          : 'bg-zinc-900 border-zinc-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="font-bold text-base truncate">{task.name}</h2>
                            {isDone && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-sm text-zinc-400 mt-0.5">
                            <span
                              className={`font-mono font-bold text-lg ${
                                isDone ? 'text-emerald-400' : 'text-white'
                              }`}
                            >
                              {formatNum(current)}
                            </span>{' '}
                            / {formatNum(target)} {UNIT_LABELS[task.unit]}
                            <span className="ml-2 text-xs text-zinc-500">({pct}%)</span>
                          </div>
                        </div>

                        <button
                          onClick={() => {
                            if (isOpen) {
                              setOpenTaskId(null);
                              setDraftValue('');
                            } else {
                              setOpenTaskId(task.id);
                              setDraftValue('');
                            }
                          }}
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                            isOpen
                              ? 'bg-zinc-700 text-white'
                              : isDone
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                          }`}
                        >
                          {isOpen ? <X className="w-5 h-5" /> : <Plus className="w-6 h-6" />}
                        </button>
                      </div>

                      {/* Barra di progresso */}
                      <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden mt-3">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isDone ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {/* Pannello Inserimento Rapido + Conferma */}
                      {isOpen && (
                        <div className="mt-4 pt-3 border-t border-zinc-800 space-y-3">
                          <div className="grid grid-cols-5 gap-1.5">
                            {QUICK_BUTTONS.map((val) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => handleQuickAdd(val)}
                                className="bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-white font-mono text-sm py-2 rounded-lg border border-zinc-700"
                              >
                                +{val}
                              </button>
                            ))}
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder={`Valore (${UNIT_LABELS[task.unit]})`}
                              value={draftValue}
                              onChange={(e) => setDraftValue(e.target.value)}
                              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2.5 text-white font-mono text-base focus:outline-none focus:border-amber-400"
                            />
                            {draftValue && (
                              <button
                                type="button"
                                onClick={() => setDraftValue('')}
                                className="px-3 bg-zinc-800 text-zinc-400 rounded-xl text-xs"
                              >
                                Azzera
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={submittingLog || !draftValue}
                              onClick={() => handleConfirmLog(task.id)}
                              className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 text-sm"
                            >
                              <Check className="w-4 h-4" /> Conferma
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ================= TAB SETUP & CATALOGO ================= */}
        {tab === 'setup' && (
          <div className="space-y-6">
            {/* 1. Sfide attive nella challenge */}
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                1. Sfide nella Challenge Attuale ({tasks.length})
              </h2>
              {tasks.length === 0 ? (
                <p className="text-sm text-zinc-500">
                  Clicca + Aggiungi dal catalogo qui sotto per comporre la challenge.
                </p>
              ) : (
                <div className="space-y-2">
                  {tasks.map((task) => (
                    <div
                      key={task.id}
                      className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-3"
                    >
                      <div className="font-semibold text-sm truncate">{task.name}</div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="number"
                          step="any"
                          value={task.target}
                          onChange={(e) => handleUpdateTaskTarget(task.id, e.target.value)}
                          className="w-24 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-sm text-white"
                        />
                        <span className="text-xs text-zinc-400 w-10">
                          {UNIT_LABELS[task.unit]}
                        </span>
                        <button
                          onClick={() => handleRemoveTask(task.id)}
                          className="text-zinc-500 hover:text-red-400 p-1.5"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 2. Catalogo Sfide (aggiungi / rinomina / elimina) */}
            <section className="space-y-3 pt-4 border-t border-zinc-800">
              <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-400">
                2. Catalogo Sfide Disponibili
              </h2>

              {/* Form nuova sfida */}
              <form onSubmit={handleCreateCatalog} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Nome nuova sfida (es. Burpees)"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  className="flex-1 min-w-[160px] bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                />
                <select
                  value={newCatUnit}
                  onChange={(e) => setNewCatUnit(e.target.value as UnitType)}
                  className="bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                >
                  <option value="rep">Valore numerico (rep)</option>
                  <option value="km">Chilometri (km)</option>
                  <option value="kg">Chili (kg)</option>
                  <option value="pezzi">Pezzi di cibo</option>
                </select>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold px-4 py-2 rounded-xl text-sm"
                >
                  Crea
                </button>
              </form>

              {/* Lista catalogo */}
              <div className="space-y-2">
                {catalog.map((item) => {
                  const isEditing = editingCatId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-2"
                    >
                      {isEditing ? (
                        <div className="flex-1 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={editCatName}
                            onChange={(e) => setEditCatName(e.target.value)}
                            className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-sm"
                          />
                          <select
                            value={editCatUnit}
                            onChange={(e) => setEditCatUnit(e.target.value as UnitType)}
                            className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-sm"
                          >
                            <option value="rep">rep</option>
                            <option value="km">km</option>
                            <option value="kg">kg</option>
                            <option value="pezzi">pezzi</option>
                          </select>
                          <button
                            onClick={() => handleSaveCatalogEdit(item.id)}
                            className="text-emerald-400 p-1"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEditingCatId(null)}
                            className="text-zinc-400 p-1"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <span className="font-medium text-sm">{item.name}</span>
                            <span className="ml-2 text-xs bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded-md">
                              {UNIT_LABELS[item.unit]}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleAddTaskToChallenge(item)}
                              className="bg-zinc-800 hover:bg-emerald-600 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Aggiungi
                            </button>
                            <button
                              onClick={() => {
                                setEditingCatId(item.id);
                                setEditCatName(item.name);
                                setEditCatUnit(item.unit);
                              }}
                              className="text-zinc-400 hover:text-white p-1.5"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteCatalog(item.id)}
                              className="text-zinc-500 hover:text-red-400 p-1.5"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ================= TAB STATISTICHE & LOG ================= */}
        {tab === 'stats' && (
          <div className="space-y-6">
            {/* Riepilogo per Sfida e Giocatore */}
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                Contributo per Sfida
              </h2>
              {tasks.map((task) => {
                const taskLogs = logs.filter((l) => l.task_id === task.id);
                const total = taskTotals[task.id] || 0;
                const byPlayer: Record<string, number> = {};
                taskLogs.forEach((l) => {
                  if (l.player_id) {
                    byPlayer[l.player_id] = (byPlayer[l.player_id] || 0) + Number(l.amount);
                  }
                });

                return (
                  <div
                    key={task.id}
                    className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm">{task.name}</span>
                      <span className="font-mono text-xs text-zinc-400">
                        {formatNum(total)} / {formatNum(Number(task.target))} {UNIT_LABELS[task.unit]}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {players.map((p) => {
                        const val = byPlayer[p.id] || 0;
                        const share = total > 0 ? Math.round((val / total) * 100) : 0;
                        return (
                          <div
                            key={p.id}
                            className="bg-zinc-950 rounded-lg px-2.5 py-2 flex items-center justify-between text-xs"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: p.color }}
                              />
                              <span className="truncate">{p.name}</span>
                            </span>
                            <span className="font-mono font-semibold text-zinc-200 ml-2">
                              {formatNum(val)} <span className="text-zinc-500">({share}%)</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Log Cronologico */}
            <section className="space-y-3 pt-4 border-t border-zinc-800">
              <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-400">
                Log Cronologico ({logs.length})
              </h2>
              {logs.length === 0 ? (
                <p className="text-sm text-zinc-500">Nessuna attività registrata ancora.</p>
              ) : (
                <div className="space-y-2">
                  {logs.map((log) => {
                    const player = log.player_id ? playerMap[log.player_id] : null;
                    const task = taskMap[log.task_id];
                    const logTime = new Date(log.created_at);
                    const relTime = session?.started_at
                      ? `+${formatDuration(
                          logTime.getTime() - new Date(session.started_at).getTime()
                        )}`
                      : logTime.toLocaleTimeString('it-IT', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        });

                    return (
                      <div
                        key={log.id}
                        className="bg-zinc-900/70 border border-zinc-800 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs text-zinc-500 shrink-0">
                            {relTime}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-bold text-white shrink-0"
                            style={{ backgroundColor: player?.color || '#52525b' }}
                          >
                            {player?.name || '???'}
                          </span>
                          <span className="truncate text-zinc-300">
                            <strong className="text-white">+{formatNum(Number(log.amount))}</strong>{' '}
                            {task ? `${UNIT_LABELS[task.unit]} ${task.name}` : 'Sfida rimossa'}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDeleteLog(log.id)}
                          className="text-zinc-600 hover:text-red-400 p-1 shrink-0"
                          title="Annulla inserimento"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* BOTTOM NAVIGATION */}
      <nav className="fixed bottom-0 inset-x-0 bg-zinc-950/95 backdrop-blur border-t border-zinc-800">
        <div className="max-w-2xl mx-auto grid grid-cols-3">
          <button
            onClick={() => setTab('live')}
            className={`py-3 flex flex-col items-center gap-1 text-xs font-semibold ${
              tab === 'live' ? 'text-amber-400' : 'text-zinc-500'
            }`}
          >
            <ListChecks className="w-5 h-5" /> Live
          </button>
          <button
            onClick={() => setTab('setup')}
            className={`py-3 flex flex-col items-center gap-1 text-xs font-semibold ${
              tab === 'setup' ? 'text-amber-400' : 'text-zinc-500'
            }`}
          >
            <Sliders className="w-5 h-5" /> Setup
          </button>
          <button
            onClick={() => setTab('stats')}
            className={`py-3 flex flex-col items-center gap-1 text-xs font-semibold ${
              tab === 'stats' ? 'text-amber-400' : 'text-zinc-500'
            }`}
          >
            <Trophy className="w-5 h-5" /> Statistiche
          </button>
        </div>
      </nav>
    </div>
  );
}
