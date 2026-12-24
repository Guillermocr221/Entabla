import { useEffect, useMemo, useState } from 'react';
import { EXPORTERS } from '../engine/exporters';
import { t } from '../i18n';
import { useApp } from '../store';

const BUTTON = 'min-h-11 rounded-[10px] px-2 text-[15px] wide:px-3 hover:bg-canvas/10 focus-visible:outline-key';

export function ExportPanel({ onClose }: { onClose: () => void }) {
  const schema = useApp((s) => s.schema);
  const [id, setId] = useState(EXPORTERS[0]?.id ?? '');
  const [copyLabel, setCopyLabel] = useState<string>(t.copy);
  const exporter = EXPORTERS.find((e) => e.id === id);
  const result = useMemo(() => exporter?.export(schema, t.warning), [exporter, schema]);

  useEffect(() => {
    if (copyLabel === t.copy) return;
    const timer = setTimeout(() => setCopyLabel(t.copy), 1500);
    return () => clearTimeout(timer);
  }, [copyLabel]);

  if (!exporter || !result) return null;

  const copy = () =>
    navigator.clipboard.writeText(result.text).then(
      () => setCopyLabel(t.copied),
      () => setCopyLabel(t.copyFailed),
    );

  const download = () => {
    const url = URL.createObjectURL(new Blob([result.text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${t.fileName}.${exporter.extension}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label={t.exportTitle}
      className="absolute inset-y-0 right-0 z-20 flex w-full max-w-[540px] flex-col bg-white text-ink shadow-[-12px_0_40px_#00201b80] [color-scheme:light]"
    >
      <nav className="flex items-center gap-0.5 bg-head px-3 py-2.5">
        <select
          aria-label={t.format}
          value={id}
          onChange={(e) => setId(e.target.value)}
          className="mr-auto min-h-11 min-w-0 rounded-[10px] border border-key bg-white px-2 focus-visible:outline-key"
        >
          {EXPORTERS.map((e) => (
            <option key={e.id} value={e.id}>
              {e.label}
            </option>
          ))}
        </select>
        <button type="button" className={BUTTON} disabled={!result.text} onClick={() => void copy()}>
          {copyLabel}
        </button>
        <button type="button" className={BUTTON} disabled={!result.text} onClick={download}>
          {t.download}
        </button>
        <button type="button" className={BUTTON} onClick={onClose}>
          {t.close}
        </button>
      </nav>
      {result.warnings.length > 0 && (
        <details open className="max-h-[35%] shrink-0 overflow-auto border-b border-head bg-hot px-4 py-2.5 text-sm">
          <summary className="cursor-pointer font-semibold">{t.warnings(result.warnings.length)}</summary>
          <ul className="mt-1 list-disc pl-5">
            {result.warnings.map((w, i) => (
              <li key={i}>{t.warning(w)}</li>
            ))}
          </ul>
        </details>
      )}
      <pre tabIndex={0} className="min-h-0 flex-1 overflow-auto p-4 font-mono text-sm leading-relaxed focus-visible:outline-key">
        {result.text || t.noTables}
      </pre>
    </section>
  );
}
