import { useT } from '../i18n';
import { useProjects } from '../store/projects';

/** Problemas al guardar, sobre el diagrama. Con la lista abierta, los muestra ella. */
export function ProjectNotice() {
  const t = useT();
  const { notice, dialog, dismiss } = useProjects();
  if (!notice || dialog) return null;
  return (
    <div role="alert" className="absolute inset-x-4 top-12 z-10 mx-auto flex max-w-[520px] items-center gap-3 rounded-xl bg-hot py-1.5 pr-1.5 pl-4 text-ink shadow-lg">
      <p className="flex-1 text-[15px]">{t.projects.notices[notice]}</p>
      <button type="button" onClick={dismiss} className="min-h-11 rounded-[10px] px-3 hover:bg-canvas/10 focus-visible:outline-key">
        {t.close}
      </button>
    </div>
  );
}
