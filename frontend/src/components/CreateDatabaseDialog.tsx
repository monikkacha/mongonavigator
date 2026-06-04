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
import { validateCollectionName, validateDatabaseName } from '@/lib/names';
import { toast } from '@/stores/toast';
import { useExplorerStore } from '@/stores/explorerStore';

interface Props {
  open: boolean;
  onClose: () => void;
  localId: string;
  backendId: string;
}

export function CreateDatabaseDialog({ open, onClose, localId, backendId }: Props) {
  const [name, setName] = useState('');
  const [coll, setColl] = useState('');
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const newTab = useExplorerStore((s) => s.newTab);

  const nameErr = validateDatabaseName(name);
  const collErr = validateCollectionName(coll);
  const canSubmit = name.length > 0 && coll.length > 0 && !nameErr && !collErr;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    try {
      await toast.promise(
        api.createDatabase(backendId, { name, initialCollection: coll }),
        {
          loading: `Creating ${name}.${coll}…`,
          success: `Database "${name}" created`,
          error: (err) => friendlyError(err),
        },
      );
      queryClient.invalidateQueries({ queryKey: ['databases', backendId] });
      queryClient.invalidateQueries({ queryKey: ['palette.collections', backendId] });
      // Land the user in the new collection.
      newTab(localId, { db: name, collection: coll });
      setName('');
      setColl('');
      onClose();
    } catch {
      // toast.promise already surfaced it
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New database</DialogTitle>
          <DialogDescription>
            MongoDB only materializes a database once it contains at least one collection — pick one
            to start with.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="db-name">Database name</Label>
            <Input
              id="db-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              className="font-mono"
            />
            {nameErr && <p className="text-xs text-destructive">{nameErr}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="db-coll">Initial collection</Label>
            <Input
              id="db-coll"
              value={coll}
              onChange={(e) => setColl(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              className="font-mono"
              onKeyDown={(e) => e.key === 'Enter' && canSubmit && submit()}
            />
            {collErr && <p className="text-xs text-destructive">{collErr}</p>}
          </div>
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
