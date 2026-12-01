/** Stable ids for the generated plants: `<species>:<n>` with n = order inside the species list (the pipeline is deterministic: fixed seeds, same specs -> same ids). */
export function assignIds<T extends { sp: string; id?: string }>(list: T[]): (T & { id: string })[] {
  const n = new Map<string, number>();
  return list.map((t) => { const i = n.get(t.sp) ?? 0; n.set(t.sp, i + 1); return { ...t, id: `${t.sp}:${i}` }; });
}
