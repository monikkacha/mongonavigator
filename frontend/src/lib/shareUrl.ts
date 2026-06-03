// Shareable URL serialization for the explorer.
//
// URL shape (decisions confirmed by the user, see roadmap):
//   /explorer/:host/:db?/:coll?
//     ?mode=find|aggregate
//     &view=documents|table
//     &filter=<base64url(EJSON)>   (omitted when {})
//     &pipeline=<base64url(EJSON)> (aggregate only)
//     &skip=<int>
//     &doc=<base64url(EJSON-stringified _id)>
//
// `:host` is the URI's `host[:port]` only — credentials never go in the URL.
// Recipients bring their own creds via the connect-redirect flow on the
// connections page.

import { EJSON } from 'bson';

export interface SharePath {
  host: string;
  db?: string;
  coll?: string;
  mode?: 'find' | 'aggregate';
  view?: 'documents' | 'table';
  /** Raw EJSON filter text. */
  filter?: string;
  /** Raw EJSON pipeline text. */
  pipeline?: string;
  skip?: number;
  /** EJSON-stringified _id (decoded form). */
  doc?: string;
}

export interface ParsedShare {
  host: string;
  db: string | null;
  coll: string | null;
  mode: 'find' | 'aggregate';
  view: 'documents' | 'table';
  filter: string | null;
  pipeline: string | null;
  skip: number;
  doc: string | null;
}

const EMPTY_FILTER_RE = /^\s*\{\s*\}\s*$/;
const EMPTY_PIPELINE_RE = /^\s*\[\s*(?:\{\s*"\$match"\s*:\s*\{\s*\}\s*\})?\s*\]\s*$/;

/** Pull `host[:port]` (or comma-separated host list) from a Mongo URI. */
export function hostFromUri(uri: string): string | null {
  const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]+@)?([^/?#]+)/.exec(uri);
  return m ? m[1] : null;
}

/** Build the canonical share URI for a host — used to prefill the connect dialog. */
export function uriFromHost(host: string): string {
  return `mongodb://${host}`;
}

// btoa / atob only handle Latin-1 — wrap to round-trip UTF-8 safely.
function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s: string): string {
  const pad = s.length % 4 === 0 ? 0 : 4 - (s.length % 4);
  const padded = (s + '='.repeat(pad)).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function encodeIfMeaningful(text: string | undefined, emptyRe: RegExp): string | null {
  if (!text) return null;
  if (emptyRe.test(text)) return null;
  return b64urlEncode(text);
}

/**
 * Encode an _id value as the URL `doc` parameter. Accepts either an already-
 * EJSON-stringified _id (what the tab store uses) or a raw BSON value.
 */
export function encodeDocId(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const ejson = typeof value === 'string' ? value : EJSON.stringify(value, { relaxed: true });
  return b64urlEncode(ejson);
}

/** Build an `/explorer/...` path string from the parts. */
export function buildExplorerPath(s: SharePath): string {
  const segs = [encodeURIComponent(s.host)];
  if (s.db) segs.push(encodeURIComponent(s.db));
  if (s.coll) segs.push(encodeURIComponent(s.coll));
  const path = '/explorer/' + segs.join('/');

  const params = new URLSearchParams();
  if (s.mode && s.mode !== 'find') params.set('mode', s.mode);
  if (s.view && s.view !== 'documents') params.set('view', s.view);
  const f = encodeIfMeaningful(s.filter, EMPTY_FILTER_RE);
  if (f) params.set('filter', f);
  const p = encodeIfMeaningful(s.pipeline, EMPTY_PIPELINE_RE);
  if (p) params.set('pipeline', p);
  if (s.skip && s.skip > 0) params.set('skip', String(s.skip));
  if (s.doc) params.set('doc', b64urlEncode(s.doc));

  const q = params.toString();
  return q ? `${path}?${q}` : path;
}

/**
 * Build the relations-graph path for one document. The starting doc's _id is
 * encoded as base64url-EJSON, same as the explorer's `doc` param.
 */
export function buildRelationsPath(opts: {
  host: string;
  db: string;
  coll: string;
  docId: unknown;
  depth?: number;
}): string {
  const segs = [opts.host, opts.db, opts.coll].map(encodeURIComponent);
  const path = `/explorer/${segs[0]}/${segs[1]}/${segs[2]}/graph`;
  const params = new URLSearchParams();
  const enc = encodeDocId(opts.docId);
  if (enc) params.set('from', enc);
  if (opts.depth && opts.depth !== 1) params.set('depth', String(opts.depth));
  const q = params.toString();
  return q ? `${path}?${q}` : path;
}

/**
 * Parse the explorer-route inputs (`:host` param + splat + querystring) into
 * a normalized share record. Returns `null` if `host` is missing/empty.
 */
export function parseExplorerLocation(
  host: string | undefined,
  splat: string | undefined,
  search: string,
): ParsedShare | null {
  if (!host) return null;
  const segs = (splat ?? '').split('/').filter(Boolean).map(decodeURIComponent);
  const db = segs[0] ?? null;
  const coll = segs[1] ?? null;

  const params = new URLSearchParams(search);
  const mode = params.get('mode') === 'aggregate' ? 'aggregate' : 'find';
  const view = params.get('view') === 'table' ? 'table' : 'documents';
  const filterEnc = params.get('filter');
  const pipelineEnc = params.get('pipeline');
  const skipStr = params.get('skip');
  const docEnc = params.get('doc');

  return {
    host: decodeURIComponent(host),
    db,
    coll,
    mode,
    view,
    filter: filterEnc ? safeDecode(filterEnc) : null,
    pipeline: pipelineEnc ? safeDecode(pipelineEnc) : null,
    skip: skipStr ? Math.max(0, parseInt(skipStr, 10) || 0) : 0,
    doc: docEnc ? safeDecode(docEnc) : null,
  };
}

function safeDecode(enc: string): string | null {
  try {
    return b64urlDecode(enc);
  } catch {
    return null;
  }
}
