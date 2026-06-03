import { Copy, Plus, X } from 'lucide-react';
import {
  useExplorerStore,
  useWorkspace,
  type TabState,
} from '@/stores/explorerStore';
import { cn } from '@/lib/utils';

interface Props {
  localId: string;
}

export function TabBar({ localId }: Props) {
  const { tabs, activeTabId } = useWorkspace(localId);
  const setActive = useExplorerStore((s) => s.setActiveTab);
  const closeTab = useExplorerStore((s) => s.closeTab);
  const duplicateTab = useExplorerStore((s) => s.duplicateTab);
  const newTab = useExplorerStore((s) => s.newTab);

  return (
    <div className="scrollbar-thin surface flex h-9 shrink-0 items-center gap-0 overflow-x-auto border-b">
      {tabs.map((tab) => (
        <TabPill
          key={tab.id}
          tab={tab}
          active={tab.id === activeTabId}
          onActivate={() => setActive(localId, tab.id)}
          onClose={() => closeTab(localId, tab.id)}
          onDuplicate={() => duplicateTab(localId, tab.id)}
        />
      ))}
      <button
        type="button"
        onClick={() => newTab(localId)}
        title="New tab"
        className="ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

interface PillProps {
  tab: TabState;
  active: boolean;
  onActivate: () => void;
  onClose: () => void;
  onDuplicate: () => void;
}

function TabPill({ tab, active, onActivate, onClose, onDuplicate }: PillProps) {
  const label = tab.collection
    ? tab.collection
    : tab.db
      ? tab.db
      : 'New tab';
  const sub = tab.collection && tab.db ? tab.db : null;

  return (
    <div
      role="tab"
      aria-selected={active}
      onClick={onActivate}
      onAuxClick={(e) => {
        // Middle-click closes, like a browser.
        if (e.button === 1) {
          e.preventDefault();
          onClose();
        }
      }}
      className={cn(
        'group relative flex h-9 max-w-[220px] cursor-pointer items-center gap-2 border-r border-border/60 px-3 text-sm transition-colors',
        active
          ? 'surface-raised text-foreground shadow-[inset_0_-2px_0_0_hsl(var(--brand))]'
          : 'text-muted-foreground hover:bg-accent/40 hover:text-foreground',
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        {sub && (
          <span className="truncate text-xs text-muted-foreground/70">{sub}/</span>
        )}
        <span className="truncate font-medium">{label}</span>
      </span>
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          title="Duplicate tab"
          onClick={(e) => {
            e.stopPropagation();
            onDuplicate();
          }}
          className="rounded p-0.5 opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100"
        >
          <Copy className="h-3 w-3" />
        </button>
        <button
          type="button"
          title="Close tab"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className={cn(
            'rounded p-0.5 transition-opacity hover:bg-accent hover:text-foreground',
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100',
          )}
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
