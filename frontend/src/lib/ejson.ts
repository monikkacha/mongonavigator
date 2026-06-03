import { EJSON } from 'bson';

// Parse the body of a response that the backend serialized via EJSON.
// Preserves ObjectId, Date, Decimal128, etc.
export function parseEjsonResponse(text: string): unknown {
  if (!text) return null;
  return EJSON.parse(text, { relaxed: true });
}

// Stringify a value for the wire (round-trip Mongo types).
export function stringifyEjson(value: unknown): string {
  return EJSON.stringify(value, { relaxed: true });
}

// Pretty-print for the editor.
export function prettyEjson(value: unknown): string {
  return EJSON.stringify(value, undefined, 2, { relaxed: true });
}
