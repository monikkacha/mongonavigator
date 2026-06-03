import { useRef } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useTheme } from '@/stores/themeStore';

interface Props {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  height?: number | string;
}

export function JsonEditor({ value, onChange, readOnly, height = '100%' }: Props) {
  const mountedRef = useRef(false);
  const theme = useTheme((s) => s.theme);

  const handleMount: OnMount = (_editor, monaco) => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
      validate: true,
      allowComments: false,
      schemas: [],
      enableSchemaRequest: false,
    });
  };

  return (
    <Editor
      height={height}
      defaultLanguage="json"
      value={value}
      theme={theme === 'dark' ? 'vs-dark' : 'light'}
      onChange={(v) => onChange?.(v ?? '')}
      onMount={handleMount}
      options={{
        readOnly,
        minimap: { enabled: false },
        fontSize: 13,
        lineNumbers: 'on',
        scrollBeyondLastLine: false,
        wordWrap: 'on',
        tabSize: 2,
        automaticLayout: true,
        renderLineHighlight: 'gutter',
        padding: { top: 12, bottom: 12 },
      }}
    />
  );
}
