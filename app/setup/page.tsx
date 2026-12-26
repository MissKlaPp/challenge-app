'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ChCatalogItem, ChTask, UnitType } from '@/types/challenge';
import { Plus, Trash2 } from 'lucide-react';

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

export default function SetupPage() {
  const [tasks, setTasks] = useState<ChTask[]>([]);
  const [catalog, setCatalog] = useState<ChCatalogItem[]>([]);

  const fetchData = useCallback(async () => {
    const [tRes, cRes] = await Promise.all([
      supabase.from('ch_tasks').select('*').order('created_at'),
      supabase.from('ch_catalog').select('*').order('created_at'),
    ]);
    if (tRes.data) setTasks(tRes.data);
    if (cRes.data) setCatalog(cRes.data);
  }, []);

  useEffect(() => {
    fetchData();
    const channel = supabase
      .channel('setup-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_tasks' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_catalog' }, fetchData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

    const handleAddTask = async (item: ChCatalogItem) => {
    const defaultTarget =
      item.unit === 'km' ? 10 : item.unit === 'kg' ? 10000 : item.unit === 'pezzi' ? 4 : 100;
    const { error } = await supabase.from('ch_tasks').insert({
      catalog_id: item.id,
      name: item.name,
      unit: item.unit,
      target: defaultTarget,
    });
    if (error) {
      alert('Errore Supabase: ' + error.message);
      return;
    }
    fetchData();
  };


  const handleUpdateTarget = async (id: string, value: string) => {
    const num = parseFloat(value.replace(',', '.'));
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, target: isNaN(num) ? 0 : num } : t)));
    if (!isNaN(num) && num >= 0) {
      await supabase.from('ch_tasks').update({ target: num }).eq('id', id);
    }
  };

  const handleRemoveTask = async (id: string) => {
    await supabase.from('ch_tasks').delete().eq('id', id);
  };

  return (
    <div className="space-y-6">
      {/* Sfide selezionate */}
      <section className="space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
          Sfide nella Challenge Attuale ({tasks.length})
        </h2>
        {tasks.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white p-4 rounded-2xl border border-slate-200">
            Scegli una o più sfide dalla lista qui sotto per iniziare.
          </p>
        ) : (
          <div className="space-y-2">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm flex items-center justify-between gap-3"
              >
                <div className="font-bold text-sm text-slate-800 truncate">{task.name}</div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    step="any"
                    value={task.target}
                    onChange={(e) => handleUpdateTarget(task.id, e.target.value)}
                    className="w-24 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-right font-mono font-bold text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                  <span className={`text-xs font-bold px-2 py-1 rounded-lg ${UNIT_BADGE[task.unit]}`}>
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

      {/* Aggiungi dal catalogo */}
      <section className="space-y-3 pt-4 border-t border-slate-200">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Aggiungi dal Catalogo
          </h2>
          <Link href="/catalogo" className="text-xs font-bold text-indigo-600 underline">
            Modifica catalogo
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {catalog.map((item) => (
            <div
              key={item.id}
              className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-sm text-slate-800 truncate">{item.name}</span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                    UNIT_BADGE[item.unit]
                  }`}
                >
                  {UNIT_LABELS[item.unit]}
                </span>
              </div>
              <button
                onClick={() => handleAddTask(item)}
                className="bg-emerald-50 hover:bg-emerald-500 text-emerald-700 hover:text-white border border-emerald-200 text-xs font-bold px-2.5 py-1.5 rounded-xl flex items-center gap-1 shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Aggiungi
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
