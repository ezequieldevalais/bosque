export const MAX_NAME = 60;
/** Name -> file slug (lowercase, accents stripped, a-z0-9 and single dashes); null when empty / too long. */
export function slugify(name: string): string | null {
  if (name.length > MAX_NAME) return null;
  const s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || null;
}
/** The only slugs the dev server accepts (no dots, no slashes: cannot leave data/saves/). */
export const isSafeSlug = (s: string): boolean => s.length <= MAX_NAME && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
