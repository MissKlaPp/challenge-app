'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { usePlayers } from '@/components/AppShell';
import { ChLog, ChSession, ChTask, UnitType } from '@/types/challenge';
import { Plus, Play, RotateCcw, CheckCircle2, Check, X, Clock } from 'lucide-react';

const UNIT_LABELS: Record<UnitType, string> = {
  rep: 'rep',
  km: 'km',
  kg: 'kg',
  pezzi: 'pezzi',
};

const UNIT_BADGE: Record<UnitType, string> = {
  rep: 'bg-sky-100 text-sky-700',
  km: 'bg-violet-100 text-violet-700',
  kg: 'bg-orange-100 text-orange-700',
  pezzi: 'bg-pink-100 text-pink-700',
};

const UNIT_BAR: Record<UnitType, string> = {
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

export default function LivePage() {
  const { activePlayerId } = usePlayers();
  const [session, setSession] = useState<ChSession | null>(null);
  const [tasks, setTasks] = useState<ChTask[]>([]);
  const [logs, setLogs] = useState<ChLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());

  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    const [sRes, tRes, lRes] = await Promise.all([
      supabase.from('ch_session').select('*').eq('id', 1).single(),
      supabase.from('ch_tasks').select('*').order('created_at'),
      supabase.from('ch_logs').select('*'),
    ]);
    if (sRes.data) setSession(sRes.data);
    if (tRes.data) setTasks(tRes.data);
    if (lRes.data) setLogs(lRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
    const channel = supabase
      .channel('live-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_session' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_tasks' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_logs' }, fetchData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

  useEffect(() => {
    if (!session?.started_at) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [session?.started_at]);

  const taskTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of logs) {
      map[l.task_id] = (map[l.task_id] || 0) + Number(l.amount);
    }
    return map;
  }, [logs]);

  const handleStart = async () => {
    await supabase
      .from('ch_session')
      .update({ started_at: new Date().toISOString() })
      .eq('id', 1);
  };

  const handleReset = async () => {
    if (!confirm('Vuoi azzerare il timer e tutti i progressi registrati?')) return;
    await supabase.from('ch_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabase.from('ch_session').update({ started_at: null }).eq('id', 1);
  };

  const handleQuickAdd = (val: number) => {
    const current = parseFloat(draftValue.replace(',', '.')) || 0;
    setDraftValue(formatNum(current + val));
  };

  const handleConfirm = async (taskId: string) => {
    const num = parseFloat(draftValue.replace(',', '.'));
    if (isNaN(num) || num <= 0 || !activePlayerId) return;
    setSubmitting(true);
    await supabase.from('ch_logs').insert({
      task_id: taskId,
      player_id: activePlayerId,
      amount: num,
    });
    setDraftValue('');
    setOpenTaskId(null);
    setSubmitting(false);
  };

  if (loading) {
    return <div className="py-16 text-center text-slate-500 font-medium">Caricamento...</div>;
  }

  const elapsedMs = session?.started_at ? now - new Date(session.started_at).getTime() : 0;
  const completedCount = tasks.filter((t) => (taskTotals[t.id] || 0) >= Number(t.target)).length;

  return (
    <div className="space-y-4">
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
              className="bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 text-sm shadow-sm"
            >
              <Play className="w-4 h-4 fill-current" /> Avvia
            </button>
          )}
          <button
            onClick={handleReset}
            className="bg-indigo-700 hover:bg-rose-500 text-white font-semibold px-3 py-2.5 rounded-xl flex items-center gap-1.5 text-sm"
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>
      </div>

      {/* Lista Sfide Live */}
      {tasks.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border-2 border-dashed border-slate-200 space-y-2">
          <p className="text-slate-500 text-sm font-medium">Nessuna sfida attiva.</p>
          <Link href="/setup" className="inline-block text-indigo-600 text-sm font-bold underline">
            Vai alla pagina Challenge per aggiungerle
          </Link>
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
                className={`rounded-2xl border-2 p-4 shadow-sm transition-all ${
                  isDone ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-base text-slate-900 truncate">{task.name}</h2>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          UNIT_BADGE[task.unit]
                        }`}
                      >
                        {UNIT_LABELS[task.unit]}
                      </span>
                      {isDone && <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />}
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
                      setOpenTaskId(isOpen ? null : task.id);
                      setDraftValue('');
                    }}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm transition-all active:scale-95 ${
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

                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden mt-3">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isDone ? 'bg-emerald-500' : UNIT_BAR[task.unit]
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {isOpen && (
                  <div className="mt-4 pt-3 border-t border-slate-200/80 space-y-3">
                    <div className="grid grid-cols-5 gap-1.5">
                      {QUICK_BUTTONS.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => handleQuickAdd(val)}
                          className="bg-indigo-50 hover:bg-indigo-100 active:scale-95 text-indigo-700 font-mono font-bold text-sm py-2.5 rounded-xl border border-indigo-200"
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
                          className="px-3 bg-slate-100 text-slate-600 font-semibold rounded-xl text-xs"
                        >
                          Azzera
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={submitting || !draftValue}
                        onClick={() => handleConfirm(task.id)}
                        className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-white font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 text-sm shadow-sm"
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
    </div>
  );
}
