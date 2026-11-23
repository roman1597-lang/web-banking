// D111: the client's two looks and how the app picks one when it opens.
export type ThemeName = 'classic' | 'y2k';

/** The localStorage key that keeps the pick across a reload. */
export const STORAGE_KEY = 'wb-theme';

const isTheme = (value: string | null): value is ThemeName =>
  value === 'classic' || value === 'y2k';

/** ?theme= in the URL wins (a shared link shows the look at once), then
 * the saved pick, then classic. An unknown name counts as unset. */
export function pickTheme(search: string, saved: string | null): ThemeName {
  const fromUrl = new URLSearchParams(search).get('theme');
  if (isTheme(fromUrl)) return fromUrl;
  return isTheme(saved) ? saved : 'classic';
}
