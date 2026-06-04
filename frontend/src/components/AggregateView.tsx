import { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type { editor as MonacoEditor } from 'monaco-editor';
import { ArrowRight, Play, ChevronRight as ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BsonValue } from './BsonValue';
import { DocumentList } from './DocumentList';
import { api, ApiError } from '@/lib/api';
import { useExplorerStore, type TabState } from '@/stores/explorerStore';
import { useTheme } from '@/stores/themeStore';
import {
  AGGREGATE_EDITOR_MAX,
  AGGREGATE_EDITOR_MIN,
  useUiLayout,
} from '@/stores/uiLayout';
import { EJSON } from 'bson';
import { cn } from '@/lib/utils';

interface Props {
  localId: string;
  backendId: string;
  tab: TabState;
  onObjectIdSearch?: (hex: string) => void;
}

interface RunResult {
  documents: Record<string, unknown>[];
  returned: number;
  limit: number;
}

interface StageCount {
  stage: number;
  count: number;
}

export function AggregateView({ localId, backendId, tab, onObjectIdSearch }: Props) {
  const theme = useTheme((s) => s.theme);
  const setPipelineText = useExplorerStore((s) => s.setPipelineText);
  const tabId = tab.id;
  const db = tab.db!;
  const coll = tab.collection!;

  const [draft, setDraft] = useState(tab.pipelineText);
  const [result, setResult] = useState<RunResult | null>(null);
  const [stages, setStages] = useState<StageCount[] | null>(null);
  const [running, setRunning] = useState(false);
  const [stagesLoading, setStagesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);

  const editorHeight = useUiLayout((s) => s.aggregateEditorHeight);
  const setEditorHeight = useUiLayout((s) => s.setAggregateEditorHeight);

  // Drag-to-resize the pipeline editor. Window listeners attached only while
  // a drag is in flight; releases on mouseup.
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

  // Sync editor with tab when the tab changes underneath us.
  useEffect(() => {
    setDraft(tab.pipelineText);
    setResult(null);
    setStages(null);
    setError(null);
  }, [tabId, tab.pipelineText]);

  function parsePipeline(text: string): Record<string, unknown>[] | { error: string } {
    try {
      const parsed = EJSON.parse(text || '[]', { relaxed: true });
      if (!Array.isArray(parsed)) return { error: 'Pipeline must be a JSON array of stages' };
      return parsed as Record<string, unknown>[];
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }

  async function run() {
    setError(null);
    setResult(null);
    const parsed = parsePipeline(draft);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setPipelineText(localId, tabId, draft);
    setRunning(true);
    try {
      const r = await api.aggregate(backendId, db, coll, { pipeline: parsed, limit: 200 });
      setResult(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  async function runStages() {
    setError(null);
    setStages(null);
    const parsed = parsePipeline(draft);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setStagesLoading(true);
    try {
      const r = await api.aggregateStages(backendId, db, coll, { pipeline: parsed });
      setStages(r.counts);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err));
    } finally {
      setStagesLoading(false);
    }
  }

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
      validate: true,
      allowComments: false,
      schemas: [],
      enableSchemaRequest: false,
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      void run();
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => {
      void runStages();
    });
  };

  // Columns to show in the result table, picked from the first doc.
  const columns = useMemo(() => {
    if (!result || result.documents.length === 0) return [] as string[];
    const seen = new Set<string>();
    for (const d of result.documents) for (const k of Object.keys(d)) seen.add(k);
    return Array.from(seen).slice(0, 8);
  }, [result]);

  const parsedPipeline = useMemo(() => parsePipeline(draft), [draft]);
  const stageCount = Array.isArray(parsedPipeline) ? parsedPipeline.length : 0;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex" style={{ height: editorHeight }}>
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
              fontSize: 13,
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              tabSize: 2,
              automaticLayout: true,
              padding: { top: 8, bottom: 8 },
            }}
          />
        </div>
        <div className="flex w-56 shrink-0 flex-col gap-1 p-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Pipeline · {stageCount} stage{stageCount === 1 ? '' : 's'}
          </p>
          <Button size="sm" onClick={run} disabled={running} title="Run (Cmd/Ctrl+Enter)">
            <Play className="h-3 w-3" /> {running ? 'Running…' : 'Run'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={runStages}
            disabled={stagesLoading}
            title="Per-stage doc counts (Cmd/Ctrl+Shift+Enter)"
          >
            <ChevronRightIcon className="h-3 w-3" /> {stagesLoading ? 'Counting…' : 'Stage counts'}
          </Button>
          {stages && (
            <div className="mt-2 space-y-1 rounded-md border bg-muted/30 p-2">
              {stages.map((s) => (
                <div
                  key={s.stage}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="text-muted-foreground">Stage {s.stage}</span>
                  <span className="flex items-center gap-1 tabular-nums">
                    <ArrowRight className="h-3 w-3 text-muted-foreground" />
                    {s.count.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* Drag handle — grab and pull down for more pipeline-editor room.
          Persisted in `mongonavigator.uiLayout.v1`. */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize pipeline editor"
        aria-valuemin={AGGREGATE_EDITOR_MIN}
        aria-valuemax={AGGREGATE_EDITOR_MAX}
        aria-valuenow={editorHeight}
        onMouseDown={startResize}
        title="Drag to resize"
        className="group flex h-1.5 shrink-0 cursor-ns-resize items-center justify-center border-b bg-transparent transition-colors hover:bg-brand/30"
      >
        <div className="h-0.5 w-8 rounded-full bg-border transition-colors group-hover:bg-brand" />
      </div>

      {error && (
        <div className="border-b bg-destructive/10 px-3 py-1 text-xs text-destructive">
          {error}
        </div>
      )}

      <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
        {!result && !running && (
          <p className="p-4 text-sm text-muted-foreground">
            Run the pipeline to see results.
          </p>
        )}
        {running && (
          <p className="p-4 text-sm text-muted-foreground">Running pipeline…</p>
        )}
        {result && result.documents.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">
            Pipeline returned no documents.
          </p>
        )}
        {result && result.documents.length > 0 && tab.viewMode === 'documents' && (
          <DocumentList
            documents={result.documents}
            loading={false}
            error={null}
            onOpen={() => { /* aggregate results aren't editable — no-op */ }}
            onObjectIdClick={onObjectIdSearch}
          />
        )}
        {result && result.documents.length > 0 && tab.viewMode === 'table' && (
          <table className="border-collapse text-sm" style={{ minWidth: '100%' }}>
            <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c}
                    className={cn(
                      'whitespace-nowrap border-b border-r px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground last:border-r-0',
                    )}
                    style={{ minWidth: 180 }}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.documents.map((doc, i) => (
                <tr key={i} className="border-b transition-colors hover:bg-accent/40">
                  {columns.map((c) => (
                    <td
                      key={c}
                      className="truncate whitespace-nowrap border-r px-3 py-2 align-top font-mono text-xs last:border-r-0"
                      style={{ minWidth: 180, maxWidth: 480 }}
                    >
                      <BsonValue value={doc[c]} onObjectIdClick={onObjectIdSearch} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {result && (
        <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
          <span>
            {result.returned} document{result.returned === 1 ? '' : 's'}{' '}
            {result.returned >= result.limit && (
              <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-300">
                capped at {result.limit}
              </span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
