import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Pace } from '../../engine';

export type ToastLevel = 'all' | 'major' | 'off';

type Settings = {
  defaultPace: Pace;
  devTools: boolean;
  /** Cannon and other sounds. */
  sound: boolean;
  /** Pop-up updates over the map (§8.2). */
  toasts: ToastLevel;
  /** Keep the screen on while a game is playing (§9). */
  keepAwake: boolean;
  /** The map's camera follows each new event. */
  follow: boolean;
  setDefaultPace: (p: Pace) => void;
  setDevTools: (on: boolean) => void;
  setSound: (on: boolean) => void;
  setToasts: (v: ToastLevel) => void;
  setKeepAwake: (on: boolean) => void;
  setFollow: (on: boolean) => void;
};

// Small per-device preferences; localStorage is fine for these (games live in IndexedDB).
export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      defaultPace: 'standard',
      devTools: false,
      sound: true,
      toasts: 'all',
      keepAwake: true,
      follow: false,
      setDefaultPace: (defaultPace) => set({ defaultPace }),
      setDevTools: (devTools) => set({ devTools }),
      setSound: (sound) => set({ sound }),
      setToasts: (toasts) => set({ toasts }),
      setKeepAwake: (keepAwake) => set({ keepAwake }),
      setFollow: (follow) => set({ follow }),
    }),
    { name: 'icehg-settings' },
  ),
);
