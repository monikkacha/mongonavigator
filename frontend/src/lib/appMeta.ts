// Single source of truth for the app's display metadata. Surfaced on the
// About page and (potentially) elsewhere. Keep this file plain — no imports
// from app code — so anywhere can read it without dependency cycles.

export const APP_META = {
  name: 'MongoNavigator',
  tagline: 'A modern, developer-first MongoDB explorer with built-in relationship visualization.',
  version: '0.1.0',
  backendVersion: '0.1.0',
  frontendVersion: '0.1.0',
  creator: {
    name: 'Monik Kacha',
    handle: 'MonikKacha',
    github: 'https://github.com/MonikKacha',
  },
  repository: 'https://github.com/MonikKacha/mongonavigator',
} as const;
