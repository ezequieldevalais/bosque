/** Pure parts of the offline setup: what the service worker precaches, and when the pre-race check lets the player start. */

/** dist-relative file paths -> URLs (relative to the SW scope) to precache. Leaves out the SW itself, the constructor, the saved builder versions and source maps. */
export function precacheUrls(files: string[]): string[] {
  const keep = files.filter((f) => f !== 'sw.js' && !f.startsWith('constructor/') && !f.startsWith('data/saves/') && !f.endsWith('.map')).sort();
  return ['./', ...keep.map((f) => './' + f)];
}

export type Checks = { downloaded: boolean; gps: boolean; camera: boolean };
/** "Comenzar" needs the game downloaded and the camera; GPS is informational only (spec), so it never blocks. */
export const canStart = (c: Checks): boolean => c.downloaded && c.camera;
