import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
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
import { api, friendlyError } from '@/lib/api';
import { validateCollectionName } from '@/lib/names';
import { toast } from '@/stores/toast';
import { useExplorerStore } from '@/stores/explorerStore';

interface Props {
  open: boolean;
  onClose: () => void;
  localId: string;
  backendId: string;
  db: string;
}

export function CreateCollectionDialog({ open, onClose, localId, backendId, db }: Props) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const newTab = useExplorerStore((s) => s.newTab);

  const err = validateCollectionName(name);
  const canSubmit = name.length > 0 && !err;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    try {
      await toast.promise(api.createCollection(backendId, db, name), {
        loading: `Creating ${db}.${name}…`,
        success: `Collection "${name}" created`,
        error: (e) => friendlyError(e),
      });
      queryClient.invalidateQueries({ queryKey: ['collections', backendId, db] });
      queryClient.invalidateQueries({ queryKey: ['palette.collections', backendId] });
      newTab(localId, { db, collection: name });
      setName('');
      onClose();
    } catch {
      // toast.promise surfaced it
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New collection in {db}</DialogTitle>
          <DialogDescription>
            Created empty; insert your first document from the explorer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="coll-name">Collection name</Label>
          <Input
            id="coll-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            className="font-mono"
            onKeyDown={(e) => e.key === 'Enter' && canSubmit && submit()}
          />
          {err && <p className="text-xs text-destructive">{err}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!canSubmit || busy}>
            {busy ? 'Creating…' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
