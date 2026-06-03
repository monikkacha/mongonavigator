import { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { JsonEditor } from './JsonEditor';
import { api, ApiError } from '@/lib/api';
import { EJSON } from 'bson';

interface Props {
  open: boolean;
  onClose: () => void;
  backendId: string;
  db: string;
  collection: string;
  onInserted?: () => void;
}

const DEFAULT_TEMPLATE = `{
  "name": "{{person.fullName}}",
  "email": "{{internet.email}}",
  "createdAt": "{{date.past:years=1}}"
}`;

export function GenerateDialog({ open, onClose, backendId, db, collection, onInserted }: Props) {
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [count, setCount] = useState(10);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Record<string, unknown>[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function parseTemplate(): Record<string, unknown> | null {
    try {
      const parsed = EJSON.parse(template, { relaxed: true });
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('Template must be a JSON object');
        return null;
      }
      setError(null);
      return parsed as Record<string, unknown>;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  async function doPreview() {
    const t = parseTemplate();
    if (!t) return;
    setBusy(true);
    try {
      const r = await api.generate(backendId, db, collection, {
        template: t,
        count: Math.min(count, 5),
        preview: true,
      });
      if ('preview' in r) setPreview(r.preview);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function doInsert() {
    const t = parseTemplate();
    if (!t) return;
    setBusy(true);
    try {
      const r = await api.generate(backendId, db, collection, { template: t, count });
      if ('insertedCount' in r) {
        onInserted?.();
        onClose();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl sm:max-w-3xl">
        <DialogHeader>
          <div className="flex items-start justify-between gap-2">
            <DialogTitle>Generate documents into {collection}</DialogTitle>
            <Link
              to="/help#generator"
              target="_blank"
              rel="noreferrer"
              title="How does this work?"
              className="inline-flex items-center gap-1 rounded border bg-card px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <HelpCircle className="h-3 w-3" />
              How it works
            </Link>
          </div>
          <DialogDescription>
            Use{' '}
            <span className="font-mono text-xs">{'{{module.method}}'}</span> tokens
            (e.g. <span className="font-mono text-xs">{'{{person.fullName}}'}</span>,{' '}
            <span className="font-mono text-xs">{'{{number.int:min=1,max=100}}'}</span>) anywhere
            in the template. They're expanded with faker.js on the server. See the{' '}
            <Link
              to="/help#generator"
              target="_blank"
              rel="noreferrer"
              className="text-brand hover:underline"
            >
              full token reference
            </Link>{' '}
            for what's available.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="gen-template">Template</Label>
            <div className="h-[200px] overflow-hidden rounded-md border">
              <JsonEditor value={template} onChange={setTemplate} />
            </div>
          </div>
          <div className="flex items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="gen-count">Count</Label>
              <Input
                id="gen-count"
                type="number"
                min={1}
                max={5000}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(5000, Number(e.target.value) || 1)))}
                className="w-32"
              />
            </div>
            <Button type="button" variant="outline" onClick={doPreview} disabled={busy}>
              Preview
            </Button>
          </div>

          {preview && (
            <div className="space-y-1">
              <Label>Preview (first {preview.length})</Label>
              <div className="h-[140px] overflow-hidden rounded-md border">
                <JsonEditor
                  value={EJSON.stringify(preview, undefined, 2, { relaxed: true })}
                  readOnly
                />
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={doInsert} disabled={busy}>
            {busy ? 'Generating…' : `Insert ${count}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
