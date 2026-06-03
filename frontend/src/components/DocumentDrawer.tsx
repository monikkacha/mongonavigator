import { useEffect, useMemo, useState } from 'react';
import { GitCompare, ListTree, Network, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BsonValue } from './BsonValue';
import { JsonEditor } from './JsonEditor';
import { DiffViewer } from './DiffViewer';
import { DocumentTree } from './DocumentTree';
import { SaveConfirmDialog } from './SaveConfirmDialog';
import { prettyEjson } from '@/lib/ejson';
import { EJSON } from 'bson';
import { cn } from '@/lib/utils';

// Fields we treat as "human-readable identifying labels" when previewing a
// document we're about to delete. First match wins.
const IDENTIFYING_FIELDS = ['name', 'email', 'title', 'slug', 'username', 'label', 'sku'];

function pickIdentifier(doc: Record<string, unknown> | null): { key: string; value: unknown } | null {
  if (!doc) return null;
  for (const k of IDENTIFYING_FIELDS) {
    if (k in doc && typeof doc[k] === 'string') return { key: k, value: doc[k] };
  }
  // Fall back to the first string field that isn't _id.
  for (const [k, v] of Object.entries(doc)) {
    if (k !== '_id' && typeof v === 'string') return { key: k, value: v };
  }
  return null;
}

export type DrawerMode = 'view' | 'insert';
type ViewMode = 'edit' | 'tree' | 'diff';

interface Props {
  open: boolean;
  onClose: () => void;
  mode: DrawerMode;
  document: Record<string, unknown> | null;
  readOnly: boolean;
  busy?: boolean;
  error?: string | null;
  onSave: (parsed: Record<string, unknown>) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  /** Fired when an ObjectId is clicked in tree view. */
  onObjectIdClick?: (hex: string) => void;
  /** When true, the delete-confirm bar is shown immediately on open. */
  initialConfirmDelete?: boolean;
  /**
   * When provided, the drawer shows a "Relations" button that opens the
   * graph view for this document. Wiring lives in the caller — the drawer
   * is collection-agnostic on purpose.
   */
  onShowRelations?: () => void;
}

export function DocumentDrawer({
  open,
  onClose,
  mode,
  document,
  readOnly,
  busy,
  error,
  onSave,
  onDelete,
  onObjectIdClick,
  initialConfirmDelete,
  onShowRelations,
}: Props) {
  const [text, setText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('edit');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingSave, setPendingSave] = useState<Record<string, unknown> | null>(null);

  // Original (server-side) representation, used as the left pane of the diff.
  const original = useMemo(
    () => (document ? prettyEjson(document) : '{}'),
    [document],
  );

  useEffect(() => {
    if (!open) return;
    if (mode === 'insert') {
      setText('{\n  \n}');
    } else if (document) {
      setText(prettyEjson(document));
    }
    setParseError(null);
    setViewMode('edit');
    setConfirmDelete(!!initialConfirmDelete);
    setPendingSave(null);
  }, [open, mode, document, initialConfirmDelete]);

  if (!open) return null;

  const dirty = mode === 'view' && text !== original;

  function handleSave() {
    setParseError(null);
    try {
      const parsed = EJSON.parse(text, { relaxed: true }) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setParseError('Document must be a JSON object');
        return;
      }
      // Inserts skip the diff modal — there's nothing to diff against.
      if (mode === 'insert') {
        void onSave(parsed);
        return;
      }
      setPendingSave(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : String(err));
    }
  }

  async function confirmSave() {
    if (!pendingSave) return;
    await onSave(pendingSave);
    setPendingSave(null);
  }

  return (
    <div className="fixed inset-0 z-40 flex animate-fade-in">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="surface-raised flex h-full w-full max-w-3xl flex-col border-l shadow-pop animate-slide-in-right">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">
              {mode === 'insert' ? 'New document' : 'Document'}
            </h2>
            {dirty && (
              <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-300">
                unsaved
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {mode === 'view' && (
              <div className="mr-2 flex rounded-md border bg-muted/40 p-0.5">
                <ToggleButton
                  active={viewMode === 'edit'}
                  onClick={() => setViewMode('edit')}
                  title="Edit raw JSON"
                >
                  <Pencil className="h-3 w-3" />
                  Edit
                </ToggleButton>
                <ToggleButton
                  active={viewMode === 'tree'}
                  onClick={() => setViewMode('tree')}
                  title="Browse as a tree"
                >
                  <ListTree className="h-3 w-3" />
                  Tree
                </ToggleButton>
                <ToggleButton
                  active={viewMode === 'diff'}
                  onClick={() => setViewMode('diff')}
                  title="Diff against the stored document"
                  disabled={!dirty && viewMode !== 'diff'}
                >
                  <GitCompare className="h-3 w-3" />
                  Diff
                </ToggleButton>
              </div>
            )}
            {mode === 'view' && onShowRelations && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onShowRelations}
                title="Investigate relationships for this document"
              >
                <Network className="h-3.5 w-3.5" /> Relations
              </Button>
            )}
            {mode === 'view' && onDelete && !readOnly && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          {mode === 'view' && viewMode === 'diff' ? (
            <DiffViewer original={original} modified={text} />
          ) : mode === 'view' && viewMode === 'tree' ? (
            <div className="scrollbar-thin h-full overflow-y-auto p-3">
              <DocumentTree
                document={document}
                onObjectIdClick={onObjectIdClick}
                fullyExpanded
              />
            </div>
          ) : (
            <JsonEditor value={text} onChange={setText} readOnly={readOnly} />
          )}
        </div>

        {(parseError || error) && (
          <div className="border-t bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {parseError ?? error}
          </div>
        )}

        {confirmDelete && document && onDelete ? (
          <DeleteConfirmBar
            document={document}
            busy={busy}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={async () => {
              await onDelete();
              setConfirmDelete(false);
            }}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 border-t p-3">
            <span className="text-xs text-muted-foreground">
              {readOnly
                ? 'Connection is read-only'
                : mode === 'insert'
                  ? 'Inserting a new document'
                  : dirty
                    ? 'You have unsaved changes'
                    : 'No changes'}
            </span>
            {!readOnly && (
              <Button onClick={handleSave} disabled={busy || (mode === 'view' && !dirty)}>
                {busy ? 'Saving…' : mode === 'insert' ? 'Insert' : 'Save'}
              </Button>
            )}
          </div>
        )}
      </aside>

      {document && pendingSave && (
        <SaveConfirmDialog
          open
          original={document}
          modified={pendingSave}
          busy={busy}
          onCancel={() => setPendingSave(null)}
          onConfirm={confirmSave}
        />
      )}
    </div>
  );
}

function DeleteConfirmBar({
  document,
  busy,
  onCancel,
  onConfirm,
}: {
  document: Record<string, unknown>;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  const id = pickIdentifier(document);
  return (
    <div className="border-t border-destructive/30 bg-destructive/5 px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-destructive">Delete this document?</p>
          <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
            <BsonValue value={document._id} />
            {id && (
              <>
                <span className="mx-1.5">·</span>
                <span>{id.key}:</span>{' '}
                <span className="text-foreground">{String(id.value)}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => void onConfirm()}
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {busy ? 'Deleting…' : 'Delete'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function ToggleButton({
  active,
  onClick,
  title,
  disabled,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
        active
          ? 'bg-card text-foreground shadow-soft'
          : 'text-muted-foreground hover:text-foreground',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      {children}
    </button>
  );
}
