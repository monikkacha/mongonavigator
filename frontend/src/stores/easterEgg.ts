import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { NAMI_MESSAGES, SECRET_CHART_MESSAGES } from '@/lib/namiMessages';

// Hidden easter-egg state. The logo is the trigger; the rare ones reveal
// the Nami navigator. Counts persist; the in-session golden-compass tint
// does not (deliberate — re-discoverable across sessions feels rewarding).
//
// Probabilities are bucketed on a single roll so the cases are mutually
// exclusive:
//   [0.000, 0.001)  → secret chart   (~0.1%)
//   [0.001, 0.010)  → standard Nami  (~0.9%)
//   [0.010, 1.000]  → nothing
// Net: about 1-in-100 sightings overall, with ~10% of those being secret.

const SECRET_CHANCE = 0.001;
const NAMI_CHANCE = 0.01;

export interface NamiPanel {
  type: 'normal' | 'secret';
  message: string;
  id: string;
}

interface State {
  logoClicks: number;
  namiSightings: number;
  secretCharts: number;
  /** True after a secret-chart discovery in this session; resets on reload. */
  goldenCompassActive: boolean;
  currentPanel: NamiPanel | null;
  clickLogo: () => void;
  dismissPanel: () => void;
}

function pickFrom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

export const useEasterEgg = create<State>()(
  persist(
    (set, get) => ({
      logoClicks: 0,
      namiSightings: 0,
      secretCharts: 0,
      goldenCompassActive: false,
      currentPanel: null,
      clickLogo: () => {
        const next = get().logoClicks + 1;
        const roll = Math.random();
        if (roll < SECRET_CHANCE) {
          set((s) => ({
            logoClicks: next,
            secretCharts: s.secretCharts + 1,
            goldenCompassActive: true,
            currentPanel: {
              type: 'secret',
              message: pickFrom(SECRET_CHART_MESSAGES),
              id: crypto.randomUUID(),
            },
          }));
        } else if (roll < NAMI_CHANCE) {
          set((s) => ({
            logoClicks: next,
            namiSightings: s.namiSightings + 1,
            currentPanel: {
              type: 'normal',
              message: pickFrom(NAMI_MESSAGES),
              id: crypto.randomUUID(),
            },
          }));
        } else {
          set({ logoClicks: next });
        }
      },
      dismissPanel: () => set({ currentPanel: null }),
    }),
    {
      name: 'mongonavigator.easterEgg.v1',
      // Don't persist the live panel or the session-scoped golden-compass
      // flag — those are derived from a single click event.
      partialize: (s) => ({
        logoClicks: s.logoClicks,
        namiSightings: s.namiSightings,
        secretCharts: s.secretCharts,
      }),
    },
  ),
);
