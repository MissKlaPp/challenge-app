export type UnitType = 'rep' | 'km' | 'kg' | 'pezzi';

export interface ChSession {
  id: number;
  started_at: string | null;
}

export interface ChPlayer {
  id: string;
  name: string;
  color: string;
  sort_order: number;
}

export interface ChCatalogItem {
  id: string;
  name: string;
  unit: UnitType;
}

export interface ChTask {
  id: string;
  catalog_id: string | null;
  name: string;
  unit: UnitType;
  target: number;
}

export interface ChLog {
  id: string;
  task_id: string;
  player_id: string | null;
  amount: number;
  created_at: string;
}
