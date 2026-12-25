import { useT } from '../i18n';
import { RECORDINGS } from '../recordings';
import { useApp } from '../store';

/** Solo existe en desarrollo: reproduce turnos grabados sin llamar a la API. */
export function DevPanel() {
  const t = useT();
  const busy = useApp((s) => s.busy);
  const playTurn = useApp((s) => s.playTurn);
  return (
    <details className="shrink-0 text-[13px] text-muted max-wide:col-span-2">
      <summary className="cursor-pointer">{t.dev.title}</summary>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {RECORDINGS.map((r) => (
          <button
            key={r.id}
            type="button"
            disabled={busy}
            onClick={() => void playTurn(r.text)}
            className="min-h-11 rounded-[10px] border border-line px-2 text-sm text-white enabled:hover:bg-white/10 disabled:opacity-40"
          >
            {t.dev.recordings[r.id]}
          </button>
        ))}
      </div>
    </details>
  );
}
