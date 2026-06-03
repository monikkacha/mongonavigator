import { Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useUiLayout, type Density } from '@/stores/uiLayout';

const OPTIONS: { value: Density; label: string; hint: string }[] = [
  { value: 'compact', label: 'Compact', hint: '100%' },
  { value: 'comfortable', label: 'Comfortable', hint: '110%' },
  { value: 'large', label: 'Large', hint: '120%' },
];

export function DensityToggle() {
  const density = useUiLayout((s) => s.density);
  const setDensity = useUiLayout((s) => s.setDensity);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="UI density" title="UI density">
          <Maximize2 className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>UI density</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {OPTIONS.map((opt) => (
          <DropdownMenuCheckItem
            key={opt.value}
            checked={density === opt.value}
            onSelect={() => setDensity(opt.value)}
          >
            <span className="flex flex-1 items-center justify-between gap-3">
              <span>{opt.label}</span>
              <span className="text-[10px] font-mono text-muted-foreground">{opt.hint}</span>
            </span>
          </DropdownMenuCheckItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
