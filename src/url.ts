/** Deployment-aware URLs: the site may live under a sub-path (GitHub Pages: /bosque/). */
export const BASE = import.meta.env.BASE_URL;
export const url = (p: string): string => BASE + p.replace(/^\//, '');
export const DEV = import.meta.env.DEV;
