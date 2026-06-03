// Walk a jsondiffpatch delta into a flat list of human-readable field changes.
// jsondiffpatch's raw delta shape is recursive and terse; this module turns it
// into the {added | removed | changed} rows the diff modal renders.

import * as jsondiffpatch from 'jsondiffpatch';
import { EJSON } from 'bson';

export type ChangeKind = 'added' | 'removed' | 'changed';

export interface FieldChange {
  kind: ChangeKind;
  path: string;
  oldValue?: unknown;
  newValue?: unknown;
}

export interface ChangeSummary {
  added: number;
  removed: number;
  changed: number;
  total: number;
}

// jsondiffpatch can't compare BSON types directly (ObjectId/Date/Decimal128).
// We normalize both sides to EJSON-relaxed first so the diff operates on
// stable serialized values, then re-attach BSON types only when displaying.
// The display layer uses the relaxed string form, which is fine — diff UX is
// about "what changed", not BSON roundtrips.
// Skipping the `textDiff` option entirely so jsondiffpatch doesn't try to
// load diff-match-patch — we render values whole, not as character diffs.
const diffPatcher = jsondiffpatch.create({
  objectHash(obj: unknown, index?: number) {
    if (obj && typeof obj === 'object' && '_id' in obj) {
      return EJSON.stringify((obj as { _id: unknown })._id);
    }
    return `$$index:${index}`;
  },
  arrays: { detectMove: true, includeValueOnMove: false },
});

function normalize(value: unknown): unknown {
  return EJSON.parse(EJSON.stringify(value, { relaxed: true }), { relaxed: true });
}

export function diffDocuments(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { changes: FieldChange[]; summary: ChangeSummary } {
  const delta = diffPatcher.diff(normalize(before), normalize(after));
  const changes: FieldChange[] = [];
  if (delta) walk(delta as Record<string, unknown>, '', changes);

  const summary: ChangeSummary = {
    added: changes.filter((c) => c.kind === 'added').length,
    removed: changes.filter((c) => c.kind === 'removed').length,
    changed: changes.filter((c) => c.kind === 'changed').length,
    total: changes.length,
  };
  return { changes, summary };
}

function walk(delta: Record<string, unknown>, path: string, out: FieldChange[]): void {
  for (const [key, value] of Object.entries(delta)) {
    // jsondiffpatch metadata keys: '_t' marks array deltas; numeric keys with
    // '_'-prefix mark removed array items.
    if (key === '_t') continue;
    const isArrayRemoval = key.startsWith('_') && /^_\d+$/.test(key);
    const displayKey = isArrayRemoval ? key.slice(1) : key;
    const subPath = path ? `${path}.${displayKey}` : displayKey;

    if (Array.isArray(value)) {
      // [new]            -> added
      // [old, new]       -> changed
      // [old, 0, 0]      -> removed
      if (value.length === 1) {
        out.push({ kind: 'added', path: subPath, newValue: value[0] });
      } else if (value.length === 3 && value[1] === 0 && value[2] === 0) {
        out.push({ kind: 'removed', path: subPath, oldValue: value[0] });
      } else if (value.length === 3 && value[2] === 3) {
        // array move — surface as changed with a hint
        out.push({ kind: 'changed', path: subPath, oldValue: `moved` });
      } else if (value.length >= 2) {
        out.push({ kind: 'changed', path: subPath, oldValue: value[0], newValue: value[1] });
      }
    } else if (value && typeof value === 'object') {
      walk(value as Record<string, unknown>, subPath, out);
    }
  }
}

export function previewValue(v: unknown): string {
  if (v === undefined) return '';
  if (v === null) return 'null';
  if (typeof v === 'string') return v;
  try {
    return EJSON.stringify(v, { relaxed: true });
  } catch {
    return String(v);
  }
}
