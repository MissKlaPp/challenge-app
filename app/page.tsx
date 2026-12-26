'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import {
  ChCatalogItem,
  ChLog,
  ChPlayer,
  ChSession,
  ChTask,
  UnitType,
} from '@/types/challenge';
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

const UNIT_BADGE_STYLES: Record<UnitType, string> = {
  rep: 'bg-sky-100 text-sky-700',
  km: 'bg-violet-100 text-violet-700',
  kg: 'bg-orange-100 text-orange-700',
  pezzi: 'bg-pink-100 text-pink-700',
};

const UNIT_BAR_COLORS: Record<UnitType, string> = {
  rep: 'bg-sky-500',
  km: 'bg-violet-500',
  kg: 'bg-orange-500',
  pezzi: 'bg-pink-500',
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

  useEffect(() => {
    if (!session?.started_at) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [session?.started_at]);

  const selectPlayer = (id: string) => {
    setActivePlayerId(id);
    localStorage.setItem('ch_player_id', id);
  };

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

  // --- AZIONI LIVE ---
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
    const defaultTarget =
      item.unit === 'km' ? 10 : item.unit === 'kg' ? 10000 : item.unit === 'pezzi' ? 4 : 100;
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
      <div className="min-h-screen bg-slate-50 text-slate-600 flex items-center justify-center font-medium">
        Caricamento challenge...
      </div>
    );
  }

  const elapsedMs = session?.started_at ? now - new Date(session.started_at).getTime() : 0;
  const completedCount = tasks.filter((t) => (taskTotals[t.id] || 0) >= Number(t.target)).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-24">
      {/* HEADER & SELEZIONE GIOCATORE */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3 shadow-xs">
        <div className="max-w-2xl mx-auto space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <span className="bg-indigo-600 text-white p-1.5 rounded-xl">
                <Trophy className="w-4 h-4" />
              </span>
              Squad Challenge
            </h1>
            <button
              onClick={() => setEditingPlayers(!editingPlayers)}
              className="text-xs font-semibold text-indigo-600 hover:bg-indigo-50 flex items-center gap-1 bg-slate-100 px-3 py-1.5 rounded-xl transition-colors"
            >
              <User className="w-3.5 h-3.5" />
              {editingPlayers ? 'Fatto' : 'Nomi'}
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

      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        {/* ================= TAB LIVE ================= */}
        {tab === 'live' && (
          <>
            {/* Barra Timer & Reset */}
            <div className="bg-indigo-600 text-white rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-indigo-200 font-semibold uppercase tracking-wider flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Tempo trascorso
                </div>
                <div className="text-3xl font-mono font-extrabold tracking-tight">
                  {session?.started_at ? formatDuration(elapsedMs) : '00:00:00'}
                </div>
                <div className="text-xs text-indigo-100 font-medium mt-0.5">
                  Completate: {completedCount} su {tasks.length}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!session?.started_at && (
                  <button
                    onClick={handleStart}
                    className="bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 text-sm shadow-sm transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" /> Avvia
                  </button>
                )}
                <button
                  onClick={handleReset}
                  className="bg-indigo-700 hover:bg-rose-500 text-white font-semibold px-3 py-2.5 rounded-xl flex items-center gap-1.5 text-sm transition-colors"
                  title="Resetta timer e progressi"
                >
                  <RotateCcw className="w-4 h-4" /> Reset
                </button>
              </div>
            </div>

            {/* Lista Sfide Live */}
            {tasks.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-2xl border-2 border-dashed border-slate-200 space-y-2">
                <p className="text-slate-500 text-sm font-medium">
                  Nessuna sfida attiva nella challenge.
                </p>
                <button
                  onClick={() => setTab('setup')}
                  className="text-indigo-600 text-sm font-bold underline"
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
                      className={`rounded-2xl border-2 p-4 shadow-xs transition-all ${
                        isDone
                          ? 'bg-emerald-50 border-emerald-400'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="font-bold text-base text-slate-900 truncate">
                              {task.name}
                            </h2>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                UNIT_BADGE_STYLES[task.unit]
                              }`}
                            >
                              {UNIT_LABELS[task.unit]}
                            </span>
                            {isDone && (
                              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                            )}
                          </div>
                          <div className="text-sm text-slate-500 mt-1">
                            <span
                              className={`font-mono font-extrabold text-xl ${
                                isDone ? 'text-emerald-600' : 'text-slate-900'
                              }`}
                            >
                              {formatNum(current)}
                            </span>{' '}
                            / {formatNum(target)} {UNIT_LABELS[task.unit]}
                            <span className="ml-2 text-xs font-bold text-slate-400">({pct}%)</span>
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
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-xs transition-all active:scale-95 ${
                            isOpen
                              ? 'bg-slate-200 text-slate-700'
                              : isDone
                              ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          }`}
                        >
                          {isOpen ? <X className="w-5 h-5" /> : <Plus className="w-6 h-6" />}
                        </button>
                      </div>

                      {/* Barra di progresso */}
                      <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden mt-3">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isDone ? 'bg-emerald-500' : UNIT_BAR_COLORS[task.unit]
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {/* Pannello Inserimento Rapido + Conferma */}
                      {isOpen && (
                        <div className="mt-4 pt-3 border-t border-slate-200/80 space-y-3">
                          <div className="grid grid-cols-5 gap-1.5">
                            {QUICK_BUTTONS.map((val) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => handleQuickAdd(val)}
                                className="bg-indigo-50 hover:bg-indigo-100 active:scale-95 text-indigo-700 font-mono font-bold text-sm py-2.5 rounded-xl border border-indigo-200 transition-colors"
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
                              className="flex-1 bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 font-mono font-bold text-base focus:outline-none focus:border-indigo-500 focus:bg-white"
                            />
                            {draftValue && (
                              <button
                                type="button"
                                onClick={() => setDraftValue('')}
                                className="px-3 bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold rounded-xl text-xs"
                              >
                                Azzera
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={submittingLog || !draftValue}
                              onClick={() => handleConfirmLog(task.id)}
                              className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-white font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 text-sm shadow-xs"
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
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                1. Sfide nella Challenge Attuale ({tasks.length})
              </h2>
              {tasks.length === 0 ? (
                <p className="text-sm text-slate-500 bg-white p-4 rounded-2xl border border-slate-200">
                  Clicca + Aggiungi dal catalogo qui sotto per comporre la challenge.
                </p>
              ) : (
                <div className="space-y-2">
                  {tasks.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs flex items-center justify-between gap-3"
                    >
                      <div className="font-bold text-sm text-slate-800 truncate">{task.name}</div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="number"
                          step="any"
                          value={task.target}
                          onChange={(e) => handleUpdateTaskTarget(task.id, e.target.value)}
                          className="w-24 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-right font-mono font-bold text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                        <span
                          className={`text-xs font-bold px-2 py-1 rounded-lg ${
                            UNIT_BADGE_STYLES[task.unit]
                          }`}
                        >
                          {UNIT_LABELS[task.unit]}
                        </span>
                        <button
                          onClick={() => handleRemoveTask(task.id)}
                          className="text-slate-400 hover:text-rose-500 p-1.5"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 2. Catalogo Sfide */}
            <section className="space-y-3 pt-4 border-t border-slate-200">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                2. Catalogo Sfide Disponibili
              </h2>

              <form onSubmit={handleCreateCatalog} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="Nome nuova sfida (es. Burpees)"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  className="flex-1 min-w-[160px] bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                />
                <select
                  value={newCatUnit}
                  onChange={(e) => setNewCatUnit(e.target.value as UnitType)}
                  className="bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800"
                >
                  <option value="rep">Valore numerico (rep)</option>
                  <option value="km">Chilometri (km)</option>
                  <option value="kg">Chili (kg)</option>
                  <option value="pezzi">Pezzi di cibo</option>
                </select>
                <button
                  type="submit"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-4 py-2.5 rounded-xl text-sm shadow-xs"
                >
                  Crea
                </button>
              </form>

              <div className="space-y-2">
                {catalog.map((item) => {
                  const isEditing = editingCatId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2"
                    >
                      {isEditing ? (
                        <div className="flex-1 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={editCatName}
                            onChange={(e) => setEditCatName(e.target.value)}
                            className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-sm"
                          />
                          <select
                            value={editCatUnit}
                            onChange={(e) => setEditCatUnit(e.target.value as UnitType)}
                            className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-sm"
                          >
                            <option value="rep">rep</option>
                            <option value="km">km</option>
                            <option value="kg">kg</option>
                            <option value="pezzi">pezzi</option>
                          </select>
                          <button
                            onClick={() => handleSaveCatalogEdit(item.id)}
                            className="text-emerald-600 p-1"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEditingCatId(null)}
                            className="text-slate-400 p-1"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-sm text-slate-800 truncate">
                              {item.name}
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                UNIT_BADGE_STYLES[item.unit]
                              }`}
                            >
                              {UNIT_LABELS[item.unit]}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => handleAddTaskToChallenge(item)}
                              className="bg-emerald-50 hover:bg-emerald-500 text-emerald-700 hover:text-white border border-emerald-200 text-xs font-bold px-2.5 py-1.5 rounded-xl flex items-center gap-1 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" /> Aggiungi
                            </button>
                            <button
                              onClick={() => {
                                setEditingCatId(item.id);
                                setEditCatName(item.name);
                                setEditCatUnit(item.unit);
                              }}
                              className="text-slate-400 hover:text-indigo-600 p-1.5"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteCatalog(item.id)}
                              className="text-slate-400 hover:text-rose-500 p-1.5"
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
            <section className="space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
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
                    className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm text-slate-900">{task.name}</span>
                      <span className="font-mono font-bold text-xs text-slate-500">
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
                            className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 flex items-center justify-between text-xs"
                          >
                            <span className="flex items-center gap-1.5 truncate font-semibold text-slate-700">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: p.color }}
                              />
                              <span className="truncate">{p.name}</span>
                            </span>
                            <span className="font-mono font-bold text-slate-900 ml-2">
                              {formatNum(val)}{' '}
                              <span className="text-slate-400 font-normal">({share}%)</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>

            <section className="space-y-3 pt-4 border-t border-slate-200">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Log Cronologico ({logs.length})
              </h2>
              {logs.length === 0 ? (
                <p className="text-sm text-slate-500 bg-white p-4 rounded-2xl border border-slate-200">
                  Nessuna attività registrata ancora.
                </p>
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
                        className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-sm shadow-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-xs font-semibold text-slate-400 shrink-0">
                            {relTime}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-lg text-xs font-bold text-white shrink-0"
                            style={{ backgroundColor: player?.color || '#64748b' }}
                          >
                            {player?.name || '???'}
                          </span>
                          <span className="truncate text-slate-700">
                            <strong className="text-slate-900">
                              +{formatNum(Number(log.amount))}
                            </strong>{' '}
                            {task ? `${UNIT_LABELS[task.unit]} ${task.name}` : 'Sfida rimossa'}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDeleteLog(log.id)}
                          className="text-slate-300 hover:text-rose-500 p-1 shrink-0"
                          title="Annulla inserimento"
                        >
                          <Trash2 className="w-4 h-4" />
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
      <nav className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 shadow-sm">
        <div className="max-w-2xl mx-auto grid grid-cols-3">
          <button
            onClick={() => setTab('live')}
            className={`py-3 flex flex-col items-center gap-1 text-xs font-bold transition-colors ${
              tab === 'live' ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            <ListChecks className="w-5 h-5" /> Live
          </button>
          <button
            onClick={() => setTab('setup')}
            className={`py-3 flex flex-col items-center gap-1 text-xs font-bold transition-colors ${
              tab === 'setup' ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            <Sliders className="w-5 h-5" /> Setup
          </button>
          <button
            onClick={() => setTab('stats')}
            className={`py-3 flex flex-col items-center gap-1 text-xs font-bold transition-colors ${
              tab === 'stats' ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            <Trophy className="w-5 h-5" /> Statistiche
          </button>
        </div>
      </nav>
    </div>
  );
}
