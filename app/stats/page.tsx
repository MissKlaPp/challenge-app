'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { usePlayers } from '@/components/AppShell';
import { ChLog, ChPlayer, ChSession, ChTask, UnitType } from '@/types/challenge';
import { Trash2 } from 'lucide-react';

const UNIT_LABELS: Record<UnitType, string> = {
  rep: 'rep',
  km: 'km',
  kg: 'kg',
  pezzi: 'pezzi',
};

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

export default function StatsPage() {
  const { players } = usePlayers();
  const [session, setSession] = useState<ChSession | null>(null);
  const [tasks, setTasks] = useState<ChTask[]>([]);
  const [logs, setLogs] = useState<ChLog[]>([]);

  const fetchData = useCallback(async () => {
    const [sRes, tRes, lRes] = await Promise.all([
      supabase.from('ch_session').select('*').eq('id', 1).single(),
      supabase.from('ch_tasks').select('*').order('created_at'),
      supabase.from('ch_logs').select('*').order('created_at', { ascending: false }),
    ]);
    if (sRes.data) setSession(sRes.data);
    if (tRes.data) setTasks(tRes.data);
    if (lRes.data) setLogs(lRes.data);
  }, []);

  useEffect(() => {
    fetchData();
    const channel = supabase
      .channel('stats-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_session' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_tasks' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_logs' }, fetchData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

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

  const handleDeleteLog = async (logId: string) => {
    if (!confirm('Eliminare questa voce dal log?')) return;
    await supabase.from('ch_logs').delete().eq('id', logId);
  };

  return (
    <div className="space-y-6">
      {/* Contributi per sfida */}
      <section className="space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
          Contributo per Sfida
        </h2>
        {tasks.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white p-4 rounded-2xl border border-slate-200">
            Nessuna sfida nella challenge attuale.
          </p>
        ) : (
          tasks.map((task) => {
            const taskLogs = logs.filter((l) => l.task_id === task.id);
            const total = taskLogs.reduce((acc, l) => acc + Number(l.amount), 0);
            const byPlayer: Record<string, number> = {};
            taskLogs.forEach((l) => {
              if (l.player_id) {
                byPlayer[l.player_id] = (byPlayer[l.player_id] || 0) + Number(l.amount);
              }
            });

            return (
              <div
                key={task.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3"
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
          })
        )}
      </section>

      {/* Log cronologico */}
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
                  className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-sm shadow-sm"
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
                      <strong className="text-slate-900">+{formatNum(Number(log.amount))}</strong>{' '}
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
  );
}
