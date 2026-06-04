import { DiffEditor } from '@monaco-editor/react';
import { useTheme } from '@/stores/themeStore';

interface Props {
  original: string;
  modified: string;
  height?: number | string;
  readOnly?: boolean;
}

export function DiffViewer({ original, modified, height = '100%', readOnly = true }: Props) {
  const theme = useTheme((s) => s.theme);

  return (
    <DiffEditor
      height={height}
      original={original}
      modified={modified}
      language="json"
      theme={theme === 'dark' ? 'vs-dark' : 'light'}
      options={{
        readOnly,
        renderSideBySide: true,
        minimap: { enabled: false },
        fontSize: 13,
        scrollBeyondLastLine: false,
        wordWrap: 'on',
        automaticLayout: true,
        renderOverviewRuler: false,
      }}
    />
  );
}
