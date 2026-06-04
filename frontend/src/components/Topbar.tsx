import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Compass, HelpCircle, Link as LinkIcon, Lock, LogOut, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from './ThemeToggle';
import { toast } from '@/stores/toast';
import { useEasterEgg } from '@/stores/easterEgg';
import { cn } from '@/lib/utils';

interface Props {
  connectionName: string;
  readOnly: boolean;
  onDisconnect: () => void;
  /** Optional handler — when present, the Cmd+K hint becomes a clickable chip. */
  onOpenPalette?: () => void;
  /**
   * Path the share button copies (absolute URL is built from window.location).
   * Omitting it hides the share affordance.
   */
  sharePath?: string;
}

export function Topbar({
  connectionName,
  readOnly,
  onDisconnect,
  onOpenPalette,
  sharePath,
}: Props) {
  const [copied, setCopied] = useState(false);
  const clickLogo = useEasterEgg((s) => s.clickLogo);
  const goldenCompass = useEasterEgg((s) => s.goldenCompassActive);

  async function copyShareLink() {
    if (!sharePath) return;
    const url = window.location.origin + sharePath;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      toast.success('Share link copied', 'Paste it to a colleague — they bring their own credentials.');
    } catch {
      toast.error('Could not copy link');
    }
  }

  return (
    <header className="surface sticky top-0 z-30 flex h-11 items-center justify-between border-b px-3">
      <div className="flex items-center gap-2.5">
        <Link
          to="/"
          onClick={clickLogo}
          className="flex items-center gap-1.5 text-sm font-semibold tracking-tight transition-opacity hover:opacity-80"
        >
          <Compass
            className={cn(
              'h-4 w-4 transition-colors',
              goldenCompass
                ? 'text-amber-400 drop-shadow-[0_0_3px_rgba(251,191,36,0.6)]'
                : 'text-brand',
            )}
          />
          <span>MongoNavigator</span>
        </Link>
        <span className="text-muted-foreground/60">/</span>
        <span className="flex items-center gap-1.5 text-sm">
          <span
            className={
              readOnly
                ? 'inline-block h-1.5 w-1.5 rounded-full bg-warning shadow-[0_0_6px_hsl(var(--warning)/0.6)]'
                : 'inline-block h-1.5 w-1.5 rounded-full bg-success shadow-[0_0_6px_hsl(var(--success)/0.6)]'
            }
            aria-hidden
          />
          <span className="font-medium">{connectionName}</span>
          {readOnly && (
            <span className="inline-flex items-center gap-1 rounded-sm border border-warning/30 bg-warning/10 px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-warning">
              <Lock className="h-2.5 w-2.5" /> read-only
            </span>
          )}
        </span>
      </div>
      <div className="flex items-center gap-1">
        {onOpenPalette && (
          <button
            type="button"
            onClick={onOpenPalette}
            title="Command palette"
            className="hidden items-center gap-2 rounded border border-border bg-surface-sunken px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:inline-flex"
          >
            <Search className="h-3 w-3" />
            <span>Search</span>
            <kbd className="rounded-sm border border-border bg-background px-1 text-[10px] font-mono leading-none text-muted-foreground">
              ⌘K
            </kbd>
          </button>
        )}
        {sharePath && (
          <Button
            variant="ghost"
            size="icon"
            onClick={copyShareLink}
            title="Copy share link"
            aria-label="Copy share link"
            className={cn(copied && 'text-success')}
          >
            {copied ? <Check className="h-4 w-4" /> : <LinkIcon className="h-4 w-4" />}
          </Button>
        )}
        <Button asChild variant="ghost" size="sm" title="Help">
          <Link to="/help" aria-label="Help">
            <HelpCircle className="h-4 w-4" /> Help
          </Link>
        </Button>
        <ThemeToggle />
        <div className="mx-1 h-5 w-px bg-border" />
        <Button variant="ghost" size="sm" onClick={onDisconnect}>
          <LogOut className="h-3.5 w-3.5" /> Disconnect
        </Button>
      </div>
    </header>
  );
}
