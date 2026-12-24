import { t } from '../i18n';
import { useVoice } from '../store/voice';
import { isBrave } from '../voice/webInput';

/** Ajustes de voz a la vista y avisos del micrófono. */
export function VoiceBar() {
  const { canDictate, output, replies, handsFree, notice } = useVoice();
  const { setReplies, setHandsFree } = useVoice.getState();
  const problem = notice
    ? t.voice.notices[notice]
    : !canDictate
      ? isBrave()
        ? t.voice.noDictationBrave
        : t.voice.noDictation
      : output === 'ready'
        ? null
        : t.voice.noOutput[output];

  return (
    <div className="shrink-0 text-[13px] text-muted max-wide:col-span-2">
      {problem && (
        <p role={notice && notice !== 'silence' ? 'alert' : undefined} className={notice && notice !== 'silence' ? 'text-[#ffb3a6]' : ''}>
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4">
        {output === 'ready' && <Toggle label={t.voice.replies} checked={replies} onChange={setReplies} />}
        {canDictate && <Toggle label={t.voice.handsFree} checked={handsFree} onChange={setHandsFree} />}
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-1.5">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4.5 accent-accent" />
      {label}
    </label>
  );
}
