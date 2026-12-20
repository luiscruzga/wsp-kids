import { createContext, useContext } from 'react';

/** 'dark' when the chat sits on a dark wallpaper or photo: loose text (names, times) switches to light. */
export const WallpaperToneContext = createContext<'dark' | 'light' | null>(null);
export const useWallpaperTone = () => useContext(WallpaperToneContext);
