// Sincronización oportunista: nunca lanza ni bloquea el juego; sin red devuelve null y el estado local sigue valiendo.
import { initial, merge, restoreState, TEAMS, type RaceState, type TeamId } from './race/engine';

const API = '/api/sync';
type Remote = Record<string, { epoch?: number; startedAt?: number | null; reached?: RaceState['reached'][TeamId] } | null>;

const fold = (r: Remote): RaceState => {
  let s = initial();
  const admin = r.admin && restoreState({ ...initial(), ...r.admin, reached: initial().reached });
  if (admin) s = merge(s, admin);
  for (const t of TEAMS) {
    const p = r[t] && restoreState({ startedAt: null, epoch: r[t]!.epoch, reached: { ...initial().reached, [t]: r[t]!.reached } });
    if (p) s = merge(s, p);
  }
  return s;
};

const post = (key: string, value: object) => fetch(API, { method: 'POST', body: JSON.stringify({ key, value }), signal: AbortSignal.timeout(4000) });

/** Trae lo remoto, lo une con el estado local, sube lo propio (el Administrador, todo) y devuelve el estado unido. */
export async function sync(local: RaceState, team: TeamId | null, admin: boolean): Promise<RaceState | null> {
  try {
    const res = await fetch(API, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const remote = (await res.json()) as Remote;
    const m = merge(local, fold(remote));
    const writes: [string, object][] = [];
    if (admin) writes.push(['admin', { epoch: m.epoch, startedAt: m.startedAt }]);
    for (const t of admin ? TEAMS : team ? [team] : []) writes.push([String(t), { epoch: m.epoch, reached: m.reached[t] }]);
    await Promise.all(writes.filter(([k, v]) => JSON.stringify(remote[k]) !== JSON.stringify(v)).map(([k, v]) => post(k, v)));
    return m;
  } catch { return null; }
}
