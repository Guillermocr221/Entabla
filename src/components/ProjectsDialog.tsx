import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { sameSchema } from '../engine/types';
import { useT } from '../i18n';
import { useApp } from '../store';
import { MAX_NAME, titleOf } from '../store/project';
import { exportProject, type ProjectSummary, useProjects } from '../store/projects';
import { downloadText } from './download';

const PRIMARY = 'min-h-11 rounded-[10px] bg-canvas px-4 font-semibold text-white enabled:hover:bg-key disabled:opacity-50';
const PLAIN = 'min-h-11 rounded-[10px] border border-key px-4 enabled:hover:bg-canvas/10 disabled:opacity-50';
const SMALL = 'min-h-11 shrink-0 rounded-[10px] px-3 enabled:hover:bg-canvas/10 disabled:opacity-50';

export function ProjectsDialog() {
  const t = useT();
  const { dialog: open, setDialog, items, id, switching, notice, create, importFile } = useProjects();
  const demo = useApp((s) => s.demo !== null);
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const title = useId();
  const others = items.filter((p) => p.id !== id);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onClose={() => setDialog(false)}
      onClick={(e) => e.target === e.currentTarget && setDialog(false)}
      className="m-auto w-[min(560px,calc(100%-2rem))] rounded-2xl bg-white text-ink shadow-2xl backdrop:bg-[#00201bb3] [color-scheme:light]"
    >
      {open && (
        <div className="flex flex-col gap-5 p-6 max-wide:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id={title} className="font-title text-[21px] font-bold">
              {t.projects.title}
            </h2>
            <button type="button" onClick={() => setDialog(false)} className={`${SMALL} focus-visible:outline-key`}>
              {t.close}
            </button>
          </div>
          {notice && (
            <p role="alert" className="rounded-[10px] bg-hot px-3 py-2">
              {t.projects.notices[notice]}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={switching} onClick={() => void create()} className={`${PRIMARY} focus-visible:outline-key`}>
              {t.projects.create}
            </button>
            <button type="button" disabled={switching} onClick={() => file.current?.click()} className={`${PLAIN} focus-visible:outline-key`}>
              {t.projects.import}
            </button>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              hidden
              aria-label={t.projects.import}
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                // Vaciarlo permite elegir otra vez el mismo archivo.
                e.target.value = '';
                if (chosen) void importFile(chosen);
              }}
            />
          </div>
          {!demo && <Current />}
          {others.length > 0 && (
            <Section title={demo ? t.projects.saved : t.projects.others}>
              {others.map((p) => (
                <Row key={p.id} project={p} />
              ))}
            </Section>
          )}
          <p className="text-sm text-type">{t.projects.where}</p>
        </div>
      )}
    </dialog>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1.5 max-h-[34vh] divide-y divide-head overflow-y-auto rounded-[10px] border border-head">{children}</ul>
    </section>
  );
}

function Current() {
  const t = useT();
  const { id, remove, switching } = useProjects();
  const { name, messages, versions, schema, busy } = useApp();
  const empty = schema.tables.length === 0 && messages.length === 0 && versions.length === 0 && !name;
  const title = titleOf({ name, messages });

  return (
    <>
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5 font-semibold">
          {t.projects.name}
          <input
            value={name}
            maxLength={MAX_NAME}
            placeholder={title || t.projects.untitled}
            onChange={(e) => useApp.getState().setName(e.target.value)}
            className="min-h-11 rounded-[10px] border border-key bg-white px-3 font-normal focus-visible:outline-key"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={empty || busy}
            onClick={() => downloadText(`${fileName(title) || t.fileName}.entabla.json`, exportProject(), 'application/json')}
            className={`${PLAIN} focus-visible:outline-key`}
          >
            {t.projects.export}
          </button>
          <Remove disabled={empty || switching} onRemove={() => remove(id)} />
        </div>
      </div>
      {versions.length > 0 && (
        <Section title={t.projects.versions}>
          {[...versions].reverse().map((v, i) => (
            <li key={`${v.at}-${i}`} className="flex items-center justify-between gap-2 py-1 pr-1 pl-3">
              <span className="min-w-0">
                <span className="block truncate">{v.label}</span>
                <span className="block text-sm text-type">
                  {t.tables(v.schema.tables.length)}, {t.date(v.at)}
                </span>
              </span>
              {sameSchema(v.schema, schema) ? (
                <span className="shrink-0 px-3 text-sm text-type">{t.projects.isCurrent}</span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t.projects.restoreVersion(v.label)}
                  onClick={() => useApp.getState().restore(v)}
                  className={`${SMALL} focus-visible:outline-key`}
                >
                  {t.projects.restore}
                </button>
              )}
            </li>
          ))}
        </Section>
      )}
    </>
  );
}

function Row({ project: p }: { project: ProjectSummary }) {
  const t = useT();
  const { open, remove, switching } = useProjects();
  const title = p.title || t.projects.untitled;
  return (
    <li className="flex items-center gap-1 pr-1">
      <button
        type="button"
        disabled={switching}
        onClick={() => void open(p.id)}
        className="min-h-14 min-w-0 flex-1 px-3 py-1.5 text-left hover:bg-canvas/10 focus-visible:outline-key"
      >
        <span className="block truncate font-medium">{title}</span>
        <span className="block text-sm text-type">
          {t.tables(p.tables)}, {t.date(p.updatedAt)}
        </span>
      </button>
      <Remove label={t.projects.removeNamed(title)} disabled={switching} onRemove={() => remove(p.id)} />
    </li>
  );
}

/** Eliminar no se puede deshacer: pide un segundo clic. */
function Remove({ label, disabled, onRemove }: { label?: string; disabled: boolean; onRemove: () => Promise<void> }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" aria-label={label} disabled={disabled} onClick={() => setAsking(true)} className={`${SMALL} focus-visible:outline-key`}>
        {t.projects.remove}
      </button>
    );
  }
  return (
    <button
      type="button"
      autoFocus
      onBlur={() => setAsking(false)}
      onClick={() => void onRemove().then(() => setAsking(false))}
      className="min-h-11 shrink-0 rounded-[10px] bg-[#a3281a] px-3 font-semibold text-white focus-visible:outline-key"
    >
      {t.projects.removeConfirm}
    </button>
  );
}

/** Nombre de archivo sin signos que algún sistema rechace. */
const fileName = (title: string) =>
  title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
