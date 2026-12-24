import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { isModelId, MODELS } from '../ai/models';
import { isLang, LANGUAGES, useLanguage, useT } from '../i18n';
import { useApp } from '../store';
import { looksLikeKey } from '../store/key';
import { setLanguage } from '../store/language';
import { useSettings } from '../store/settings';

const PRIMARY = 'min-h-11 rounded-[10px] bg-canvas px-4 font-semibold text-white hover:bg-key';
const PLAIN = 'min-h-11 rounded-[10px] border border-key px-4 hover:bg-canvas/10';

export function SettingsDialog() {
  const t = useT();
  const { open, setOpen, model, setModel } = useSettings();
  const lang = useLanguage((s) => s.lang);
  const usage = useApp((s) => s.usage);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();

  useEffect(() => {
    if (!open) return dialog.current?.close();
    dialog.current?.showModal();
    // Sin clave, lo primero es ponerla.
    dialog.current?.querySelector('input')?.focus();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onClose={() => setOpen(false)}
      // Un clic en el fondo cae sobre el propio dialog; dentro, sobre su contenido.
      onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      className="m-auto w-[min(480px,calc(100%-2rem))] rounded-2xl bg-white text-ink shadow-2xl backdrop:bg-[#00201bb3] [color-scheme:light]"
    >
      {open && (
        <div className="flex flex-col gap-5 p-6 max-wide:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id={title} className="font-title text-[21px] font-bold">
              {t.settings}
            </h2>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-[10px] px-3 hover:bg-canvas/10 focus-visible:outline-key">
              {t.close}
            </button>
          </div>
          <KeySection />
          <label className="flex flex-col gap-1.5 font-semibold">
            {t.model}
            <select
              value={model}
              onChange={(e) => isModelId(e.target.value) && setModel(e.target.value)}
              className="min-h-11 rounded-[10px] border border-key bg-white px-2 font-normal focus-visible:outline-key"
            >
              {MODELS.map(({ id }) => (
                <option key={id} value={id}>
                  {t.models[id].name} ({t.models[id].hint})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 font-semibold">
            {t.language}
            <select
              value={lang}
              onChange={(e) => isLang(e.target.value) && setLanguage(e.target.value)}
              className="min-h-11 rounded-[10px] border border-key bg-white px-2 font-normal focus-visible:outline-key"
            >
              {Object.entries(LANGUAGES).map(([id, { name }]) => (
                <option key={id} value={id} lang={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-type" data-testid="usage">
            {t.tokens}: {t.tokenCount(usage.input, usage.output)}
          </p>
        </div>
      )}
    </dialog>
  );
}

function KeySection() {
  const t = useT();
  const { hasKey, remembered, connect, disconnect } = useSettings();
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const error = useId();

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const key = input.current?.value.trim() ?? '';
    if (!looksLikeKey(key)) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    connect(key, e.currentTarget.querySelector<HTMLInputElement>('[type=checkbox]')?.checked ?? false);
  };

  if (hasKey) {
    return (
      <section className="flex flex-col items-start gap-3">
        <p>{remembered ? t.key.connectedDevice : t.key.connectedTab}</p>
        <button type="button" onClick={disconnect} className={`${PLAIN} focus-visible:outline-key`}>
          {t.key.forget}
        </button>
      </section>
    );
  }

  return (
    // Los campos no llevan `name`: aunque fallara el script, el navegador no los pondría en la URL.
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <h3 className="font-title text-lg font-bold">{t.key.title}</h3>
      <p>{t.key.intro}</p>
      <p>
        {t.key.advice}{' '}
        <a
          href="https://platform.claude.com/settings/keys"
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-key underline focus-visible:outline-key"
        >
          {t.key.console}
        </a>
      </p>
      <label className="flex flex-col gap-1.5 font-semibold">
        {t.key.label}
        <input
          ref={input}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-…"
          aria-invalid={invalid}
          aria-describedby={invalid ? error : undefined}
          onChange={() => setInvalid(false)}
          className="min-h-11 rounded-[10px] border border-key bg-white px-3 font-normal focus-visible:outline-key"
        />
      </label>
      {invalid && (
        <p id={error} role="alert" className="text-sm text-fk">
          {t.key.invalid}
        </p>
      )}
      <label className="flex items-start gap-2.5">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-key" />
        <span>
          {t.key.remember}
          <span className="block text-sm text-type">{t.key.rememberHint}</span>
        </span>
      </label>
      <button type="submit" className={`${PRIMARY} focus-visible:outline-key`}>
        {t.key.connect}
      </button>
      <p className="text-sm text-type">{t.key.privacy}</p>
    </form>
  );
}
