import { t } from '../i18n';
import { RECORDINGS } from '../recordings';
import { useApp } from '../store';

/** Solo existe en desarrollo: reproduce turnos grabados sin llamar a la API. */
export function DevPanel() {
  const busy = useApp((s) => s.busy);
  const playTurn = useApp((s) => s.playTurn);
  return (
    <section aria-label={t.dev.title} className="shrink-0 border-t border-line pt-3">
      <h2 className="mb-2 text-[13px] text-muted">{t.dev.title}</h2>
      <div className="grid grid-cols-2 gap-2">
        {RECORDINGS.map((r) => (
          <button
            key={r.id}
            type="button"
            disabled={busy}
            onClick={() => void playTurn(r.text)}
            className="min-h-11 rounded-[10px] border border-line px-2 text-sm enabled:hover:bg-white/10 disabled:opacity-40"
          >
            {t.dev.recordings[r.id]}
          </button>
        ))}
      </div>
    </section>
  );
}
