// Navigator-flavored aphorisms surfaced on the rare logo-click easter egg.
// The voice should be matter-of-fact navigator wisdom — not anime quotes.
// MongoNavigator → Navigator → Nami, but the reference should land for those
// who get it without alienating those who don't.

export const NAMI_MESSAGES: readonly string[] = [
  'The shortest route between two collections is usually an index.',
  "I've mapped stranger seas than this schema.",
  'Navigation tip: always back up before adventure.',
  "Today's forecast: 90% queries, 10% debugging.",
  "I've seen Grand Line maps with fewer relationships than this database.",
  "Today's route looks clear. Avoid deleting production data.",
  'Every great navigator trusts their backups.',
  'Even the best route starts with a good query.',
  'The wind favors aggregations today.',
  'Two things never change: $where is banned, and indexes save lives.',
  'Plot your course with `_id`. Trust the compass.',
  'Storms ahead in COLLSCAN territory.',
  'A clean schema is half the voyage.',
  'Some routes look longer on the map than they really are.',
  'The deepest ocean is shallower than an unbounded $lookup.',
  'Heading: northeast. Bearing: ObjectId.',
  'The treasure was the indexes we made along the way.',
  'Always set a limit. Even on dreams.',
  'Charts updated. Bookmark your favorites.',
  'If a query takes more than ten seconds, plot a different route.',
  'Knowledge of currents is worth more than gold. And so are indexes.',
  'Beware of pipelines that claim to know aggregations better than you.',
  'A good navigator never forgets the compass — even when the map is dark.',
  'No storm lasts longer than a poorly indexed sort.',
  'The Grand Line of databases is the production cluster.',
] as const;

export const SECRET_CHART_MESSAGES: readonly string[] = [
  'A hidden route is the cartographer\'s gift to the patient.',
  'You followed the compass past where the maps end.',
  'Some charts are only drawn for those who keep clicking.',
  'The North Star points one way. You found another.',
] as const;
