'use client';

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { ChCatalogItem, UnitType } from '@/types/challenge';
import { Pencil, Trash2, Check, X } from 'lucide-react';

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

export default function CatalogoPage() {
  const [catalog, setCatalog] = useState<ChCatalogItem[]>([]);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState<UnitType>('rep');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState<UnitType>('rep');

  const fetchCatalog = useCallback(async () => {
    const { data } = await supabase.from('ch_catalog').select('*').order('created_at');
    if (data) setCatalog(data);
  }, []);

  useEffect(() => {
    fetchCatalog();
    const channel = supabase
      .channel('catalog-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_catalog' }, fetchCatalog)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchCatalog]);

    const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const { error } = await supabase.from('ch_catalog').insert({
      name: newName.trim(),
      unit: newUnit,
    });
    if (error) {
      alert('Errore Supabase: ' + error.message);
      return;
    }
    setNewName('');
    fetchCatalog();
  };


  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) return;
    await supabase
      .from('ch_catalog')
      .update({ name: editName.trim(), unit: editUnit })
      .eq('id', id);
    await supabase
      .from('ch_tasks')
      .update({ name: editName.trim(), unit: editUnit })
      .eq('catalog_id', id);
    setEditingId(null);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Eliminare questa sfida dal catalogo?')) return;
    await supabase.from('ch_catalog').delete().eq('id', id);
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
          Crea Nuova Sfida
        </h2>
        <form onSubmit={handleCreate} className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Nome sfida (es. Burpees, Dips...)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex-1 min-w-[160px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 focus:bg-white"
          />
          <select
            value={newUnit}
            onChange={(e) => setNewUnit(e.target.value as UnitType)}
            className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800"
          >
            <option value="rep">Valore numerico (rep)</option>
            <option value="km">Chilometri (km)</option>
            <option value="kg">Chili (kg)</option>
            <option value="pezzi">Pezzi di cibo</option>
          </select>
          <button
            type="submit"
            className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-4 py-2.5 rounded-xl text-sm shadow-sm"
          >
            Crea
          </button>
        </form>
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Sfide Salvate ({catalog.length})
        </h2>
        {catalog.map((item) => {
          const isEditing = editingId === item.id;
          return (
            <div
              key={item.id}
              className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2 shadow-sm"
            >
              {isEditing ? (
                <div className="flex-1 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  />
                  <select
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value as UnitType)}
                    className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  >
                    <option value="rep">rep</option>
                    <option value="km">km</option>
                    <option value="kg">kg</option>
                    <option value="pezzi">pezzi</option>
                  </select>
                  <button
                    onClick={() => handleSaveEdit(item.id)}
                    className="bg-emerald-500 text-white p-1.5 rounded-lg"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    className="bg-slate-200 text-slate-600 p-1.5 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-sm text-slate-800 truncate">{item.name}</span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        UNIT_BADGE[item.unit]
                      }`}
                    >
                      {UNIT_LABELS[item.unit]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => {
                        setEditingId(item.id);
                        setEditName(item.name);
                        setEditUnit(item.unit);
                      }}
                      className="text-slate-400 hover:text-indigo-600 p-1.5"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(item.id)}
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
      </section>
    </div>
  );
}
