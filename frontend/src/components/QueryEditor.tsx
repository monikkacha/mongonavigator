import { useEffect, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { Clock, HelpCircle, History, Play, Star, Trash2, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { editor as MonacoEditor } from 'monaco-editor';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  historyKey,
  isFavorite,
  useCollectionBucket,
  useQueryHistory,
} from '@/stores/queryHistory';
import { useTheme } from '@/stores/themeStore';
import {
  QUERY_EDITOR_MAX,
  QUERY_EDITOR_MIN,
  useUiLayout,
} from '@/stores/uiLayout';
import { cn } from '@/lib/utils';

interface Props {
  localId: string;
  db: string;
  collection: string;
  /** Latest applied filter (truth lives in the explorer store). */
  appliedText: string;
  onApply: (text: string) => void;
  onExplain: (text: string) => void;
  busy?: boolean;
}


export function QueryEditor({
  localId,
  db,
  collection,
  appliedText,
  onApply,
  onExplain,
  busy,
}: Props) {
  const theme = useTheme((s) => s.theme);
  const key = historyKey(localId, db, collection);
  const bucket = useCollectionBucket(key);
  const pushHistory = useQueryHistory((s) => s.push);
  const toggleFavorite = useQueryHistory((s) => s.toggleFavorite);
  const removeHistory = useQueryHistory((s) => s.removeHistory);
  const removeFavorite = useQueryHistory((s) => s.removeFavorite);
  const clearHistory = useQueryHistory((s) => s.clearHistory);

  const [draft, setDraft] = useState(appliedText);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const editorHeight = useUiLayout((s) => s.queryEditorHeight);
  const setEditorHeight = useUiLayout((s) => s.setQueryEditorHeight);

  // Drag-to-resize the Monaco area. We attach window listeners only while a
  // drag is in flight (mousedown → mousemove → mouseup), so the rest of the
  // app keeps responding normally.
  function startResize(e: React.MouseEvent) {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = editorHeight;
    const onMove = (ev: MouseEvent) => {
      setEditorHeight(startHeight + (ev.clientY - startY));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
  }

  // When the applied filter changes from outside (e.g. tab switch / history
  // pick), sync the draft so Monaco shows the active filter.
  useEffect(() => {
    setDraft(appliedText);
  }, [appliedText, localId, db, collection]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
      validate: true,
      allowComments: false,
      schemas: [],
      enableSchemaRequest: false,
    });
    // Cmd/Ctrl+Enter applies. Cmd/Ctrl+Shift+Enter explains.
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      const value = editor.getValue();
      apply(value);
    });
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      () => {
        const value = editor.getValue();
        explain(value);
      },
    );
  };

  function apply(text: string) {
    const next = text.trim() || '{}';
    onApply(next);
    pushHistory(key, next);
  }

  function explain(text: string) {
    const next = text.trim() || '{}';
    pushHistory(key, next);
    onExplain(next);
  }

  function loadEntry(text: string) {
    setDraft(text);
    editorRef.current?.setValue(text);
    editorRef.current?.focus();
  }

  const favorited = isFavorite(bucket, draft);

  return (
    <div className="border-b">
      <div className="flex items-stretch" style={{ height: editorHeight }}>
        <div className="flex-1 border-r" style={{ height: editorHeight }}>
          <Editor
            height={editorHeight}
            defaultLanguage="json"
            value={draft}
            onChange={(v) => setDraft(v ?? '')}
            onMount={handleMount}
            theme={theme === 'dark' ? 'vs-dark' : 'light'}
            options={{
              minimap: { enabled: false },
              lineNumbers: 'off',
              folding: false,
              fontSize: 13,
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              tabSize: 2,
              automaticLayout: true,
              padding: { top: 8, bottom: 8 },
              renderLineHighlight: 'none',
              overviewRulerLanes: 0,
              hideCursorInOverviewRuler: true,
              scrollbar: { vertical: 'auto', horizontal: 'hidden' },
            }}
          />
        </div>

        <div className="flex w-44 shrink-0 flex-col gap-1 p-1.5">
          <Button
            size="sm"
            onClick={() => apply(draft)}
            disabled={busy}
            title="Apply (Cmd/Ctrl+Enter)"
          >
            <Play className="h-3 w-3" /> Apply
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => explain(draft)}
            disabled={busy}
            title="Explain (Cmd/Ctrl+Shift+Enter)"
          >
            <Zap className="h-3 w-3" /> Explain
          </Button>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="flex-1"
              onClick={() => toggleFavorite(key, draft)}
              title={
                favorited
                  ? 'Unfavorite this query'
                  : 'Save as favorite — find it in the History menu (clock icon)'
              }
            >
              <Star
                className={cn(
                  'h-3.5 w-3.5',
                  favorited && 'fill-amber-400 text-amber-400',
                )}
              />
            </Button>
            <HistoryMenu
              bucket={bucket}
              onLoad={loadEntry}
              onRemoveHistory={(id) => removeHistory(key, id)}
              onRemoveFavorite={(id) => removeFavorite(key, id)}
              onClearHistory={() => clearHistory(key)}
            />
          </div>
        </div>
      </div>
      {/* Drag handle — grab and pull down to give the editor more room for
          multi-line / nested queries. Persisted in `mongonavigator.uiLayout.v1`. */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize query editor"
        aria-valuemin={QUERY_EDITOR_MIN}
        aria-valuemax={QUERY_EDITOR_MAX}
        aria-valuenow={editorHeight}
        onMouseDown={startResize}
        title="Drag to resize"
        className="group flex h-1.5 cursor-ns-resize items-center justify-center bg-transparent transition-colors hover:bg-brand/30"
      >
        <div className="h-0.5 w-8 rounded-full bg-border transition-colors group-hover:bg-brand" />
      </div>
    </div>
  );
}

interface HistoryMenuProps {
  bucket: { history: ReturnType<typeof useCollectionBucket>['history']; favorites: ReturnType<typeof useCollectionBucket>['favorites'] };
  onLoad: (text: string) => void;
  onRemoveHistory: (id: string) => void;
  onRemoveFavorite: (id: string) => void;
  onClearHistory: () => void;
}

function HistoryMenu({
  bucket,
  onLoad,
  onRemoveHistory,
  onRemoveFavorite,
  onClearHistory,
}: HistoryMenuProps) {
  const hasAny = bucket.history.length > 0 || bucket.favorites.length > 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" className="flex-1" title="History & favorites">
          <History className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[420px] w-[360px] overflow-y-auto">
        <div className="flex items-center justify-between border-b px-2 py-1">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Query history
          </span>
          <Link
            to="/help#favorites"
            target="_blank"
            rel="noreferrer"
            title="What's the difference between Favorites and Recent?"
            className="inline-flex items-center gap-1 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <HelpCircle className="h-3 w-3" />
          </Link>
        </div>
        {!hasAny && (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">
            No history yet. Apply or star a query to see it here.
          </p>
        )}
        {bucket.favorites.length > 0 && (
          <>
            <DropdownMenuLabel className="flex items-center gap-1">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> Favorites
            </DropdownMenuLabel>
            {bucket.favorites.map((e) => (
              <Row
                key={e.id}
                text={e.text}
                at={null}
                onLoad={() => onLoad(e.text)}
                onRemove={() => onRemoveFavorite(e.id)}
              />
            ))}
            <DropdownMenuSeparator />
          </>
        )}
        {bucket.history.length > 0 && (
          <>
            <DropdownMenuLabel className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" /> Recent
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onClearHistory();
                }}
                className="text-[10px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            </DropdownMenuLabel>
            {bucket.history.map((e) => (
              <Row
                key={e.id}
                text={e.text}
                at={e.at}
                onLoad={() => onLoad(e.text)}
                onRemove={() => onRemoveHistory(e.id)}
              />
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Row({
  text,
  at,
  onLoad,
  onRemove,
}: {
  text: string;
  at: number | null;
  onLoad: () => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenuItem
      onSelect={(e) => {
        e.preventDefault();
        onLoad();
      }}
      className="group flex items-center justify-between gap-2"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-xs">{text}</p>
        {at !== null && (
          <p className="text-[10px] text-muted-foreground">{formatAgo(at)}</p>
        )}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onRemove();
        }}
        className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
        title="Remove"
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </DropdownMenuItem>
  );
}

function formatAgo(at: number): string {
  const diff = Date.now() - at;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago`;
}
