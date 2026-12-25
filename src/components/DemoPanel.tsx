import { useLanguage, useT } from '../i18n';
import { DEMO } from '../recordings/demo';
import { useApp } from '../store';
import { useSettings } from '../store/settings';

/** Aviso de que las respuestas son grabadas, o de que falta la clave para seguir. */
export function DemoPanel() {
  const t = useT();
  const lang = useLanguage((s) => s.lang);
  const demo = useApp((s) => s.demo);
  const busy = useApp((s) => s.busy);
  const hasKey = useSettings((s) => s.hasKey);
  const setOpen = useSettings((s) => s.setOpen);
  if (hasKey) return null;

  return (
    <section
      aria-label={demo === null ? t.settings : t.demo.title}
      className="shrink-0 rounded-xl border border-line p-3 text-sm max-wide:col-span-2 max-wide:py-2"
    >
      {demo === null ? (
        <p>{t.noKey}</p>
      ) : (
        <p>
          <strong className="font-semibold text-accent">{t.demo.title}.</strong> {t.demo.text}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-11 flex-1 rounded-[10px] bg-accent px-3 font-semibold text-ink hover:bg-white"
        >
          {t.demo.connect}
        </button>
        {demo !== null && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void useApp.getState().playDemo()}
            className="min-h-11 flex-1 rounded-[10px] border border-line px-3 enabled:hover:bg-white/10 disabled:opacity-40"
          >
            {demo < DEMO[lang].length ? t.demo.next : t.demo.again}
          </button>
        )}
      </div>
    </section>
  );
}
