import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { api, ApiError } from '@/lib/api';
import { useSavedConnections, type SavedConnection } from '@/stores/savedConnections';

interface Props {
  /**
   * When set, the form pre-fills with this connection and submitting calls
   * `update` instead of `add`. The returned object is the patched record.
   */
  editing?: SavedConnection;
  /**
   * Prefill the URI field in *new*-connection mode — used by share-link
   * landings where the recipient needs to save a credentialed URI for a
   * host they don't yet have.
   */
  prefillUri?: string;
  onSaved: (saved: SavedConnection) => void;
  onCancel?: () => void;
}

export function NewConnectionForm({ editing, prefillUri, onSaved, onCancel }: Props) {
  const [name, setName] = useState(editing?.name ?? '');
  const [uri, setUri] = useState(
    editing?.uri ?? prefillUri ?? 'mongodb://localhost:27017',
  );
  const [readOnly, setReadOnly] = useState(editing?.readOnly ?? false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = useSavedConnections((s) => s.add);
  const update = useSavedConnections((s) => s.update);

  const canSubmit = name.trim() && uri.trim();
  const isEdit = !!editing;

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await api.testConnection(uri);
      setTestResult(result.ok ? { ok: true } : { ok: false, error: result.error });
    } catch (err) {
      setTestResult({ ok: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (editing) {
        const patch = { name: name.trim(), uri: uri.trim(), readOnly };
        update(editing.localId, patch);
        onSaved({ ...editing, ...patch });
      } else {
        const saved = add({ name: name.trim(), uri: uri.trim(), readOnly });
        onSaved(saved);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="conn-name">Name</Label>
        <Input
          id="conn-name"
          placeholder="local dev"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="conn-uri">MongoDB URI</Label>
        <Input
          id="conn-uri"
          placeholder="mongodb://..."
          value={uri}
          onChange={(e) => setUri(e.target.value)}
          spellCheck={false}
          className="font-mono text-sm"
        />
        <p className="text-xs text-muted-foreground">
          Stored in browser localStorage. Don't use this for prod credentials yet.
        </p>
      </div>
      <div className="flex items-center justify-between rounded-md border p-3">
        <div>
          <Label htmlFor="conn-readonly">Read-only</Label>
          <p className="text-xs text-muted-foreground">Blocks insert / update / delete on this connection.</p>
        </div>
        <Switch id="conn-readonly" checked={readOnly} onCheckedChange={setReadOnly} />
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" onClick={handleTest} disabled={!uri.trim() || testing}>
          {testing ? 'Testing…' : 'Test connection'}
        </Button>
        {testResult && (
          <span className={testResult.ok ? 'text-sm text-success' : 'text-sm text-destructive'}>
            {testResult.ok ? 'OK' : testResult.error}
          </span>
        )}
      </div>

      {isEdit && (
        <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground">
          Edits apply on the next reconnect. The currently-live backend session keeps using the
          URI it was opened with — disconnect and reopen to use the updated value.
        </p>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={!canSubmit}>
          {isEdit ? 'Save changes' : 'Save'}
        </Button>
      </div>
    </form>
  );
}
