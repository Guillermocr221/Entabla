import { create } from 'zustand';
import { deleteProject, getProject, listProjects, putProject, type StoredProject } from './db';
import { type AppState, useApp } from './index';
import { EMPTY_PROJECT, isEmpty, parseProject, type Project, type ProjectProblem, serializeProject, titleOf } from './project';
import { voice } from './voice';

/** Dónde guardaba el proyecto único la fase 2. */
const LEGACY = 'entabla:proyecto';
const LAST = 'entabla:abierto';
/** Cambios que no dio tiempo a guardar al cerrar, uno por proyecto. */
const PENDING = 'entabla:pendiente:';
const SAVE_MS = 250;
const MAX_FILE = 10 * 1024 * 1024;

export type ProjectNotice = ProjectProblem | 'not-saved' | 'not-opened' | 'too-big' | 'copied';
export type ProjectSummary = Omit<StoredProject, 'data' | 'rev'>;

interface ProjectsStore {
  readonly id: string;
  readonly items: readonly ProjectSummary[];
  readonly dialog: boolean;
  /** Se está cambiando de proyecto. */
  readonly switching: boolean;
  readonly notice: ProjectNotice | null;

  setDialog(open: boolean): void;
  dismiss(): void;
  create(): Promise<void>;
  open(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Abre un archivo como proyecto nuevo. */
  importFile(file: File): Promise<void>;
}

/** Último guardado del proyecto abierto, para no pisar lo que escriba otra pestaña. */
let rev: string | null = null;
/** Revisión del guardado en camino: si la página se cierra, puede que llegue o que no. */
let writing: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Los guardados van en fila. */
let saving: Promise<unknown> = Promise.resolve();
/** Lo último que se escribió, para no repetirlo. */
let written = '';

export const useProjects = create<ProjectsStore>()((set, get) => {
  const refresh = async () => {
    const items = await listProjects();
    set({ items: items.map(({ id, title, tables, updatedAt }) => ({ id, title, tables, updatedAt })) });
  };

  /** Deja el proyecto actual guardado y quieto, y pone otro en su lugar. */
  const switchTo = async (find: () => Promise<{ id: string; rev: string | null; project: Project } | ProjectNotice>) => {
    if (get().switching) return;
    set({ switching: true, notice: null });
    try {
      voice.cancel();
      await useApp.getState().halt();
      voice.silence();
      // Si lo actual no se pudo guardar, cambiar lo perdería.
      if (!(await save())) return;
      const next = await find();
      if (typeof next === 'string') return set({ notice: next });
      rev = next.rev;
      // Abrir no es modificar: sin cambios no se vuelve a guardar.
      written = next.rev === null ? '' : next.id + serializeProject(next.project);
      remember(next.id);
      set({ id: next.id, dialog: false });
      useApp.getState().open(next.project);
    } catch {
      set({ notice: 'not-opened' });
    } finally {
      set({ switching: false });
    }
  };

  return {
    id: crypto.randomUUID(),
    items: [],
    dialog: false,
    switching: false,
    notice: null,

    setDialog(dialog) {
      set({ dialog, notice: null });
      if (dialog) void save().then(refresh).catch(() => set({ notice: 'not-opened' }));
    },
    dismiss: () => set({ notice: null }),

    create: () => switchTo(async () => ({ id: crypto.randomUUID(), rev: null, project: EMPTY_PROJECT })),

    open: (id) =>
      switchTo(async () => {
        const stored = await getProject(id);
        const project = stored ? parseProject(stored.data) : 'not-opened';
        return stored && typeof project !== 'string' ? { id, rev: stored.rev, project } : (project as ProjectNotice);
      }),

    async remove(id) {
      try {
        if (id === get().id) {
          await useApp.getState().halt();
          clearTimeout(timer);
          await saving;
          await deleteProject(id);
          rev = null;
          const fresh = crypto.randomUUID();
          remember(fresh);
          set({ id: fresh });
          useApp.getState().open(EMPTY_PROJECT);
        } else await deleteProject(id);
        // Que no reaparezca al volver a abrir.
        forgetPending(id);
        await refresh();
      } catch {
        set({ notice: 'not-saved' });
      }
    },

    importFile: (file) =>
      switchTo(async () => {
        if (file.size > MAX_FILE) return 'too-big';
        const project = parseProject(await file.text());
        return typeof project === 'string' ? project : { id: crypto.randomUUID(), rev: null, project };
      }).then(() => void save()),
  };
});

/** El proyecto abierto, sin lo que solo importa en pantalla. */
export function currentProject(s: AppState = useApp.getState()): Project {
  const messages = s.messages.flatMap((m) => (m.kind === 'error' || m.kind === 'stopped' ? [] : [m]));
  return { name: s.name, schema: s.schema, pins: s.pins, turns: s.turns, messages, versions: s.versions, draft: s.draft };
}

/** Archivo para llevar el proyecto a otro equipo. El borrador se queda: no es parte del diseño. */
export const exportProject = () => serializeProject({ ...currentProject(), draft: '' });

/** Guarda ya lo pendiente. Devuelve si el proyecto quedó a salvo. */
function save(): Promise<boolean> {
  clearTimeout(timer);
  timer = undefined;
  const result = saving.then(write).then(
    () => true,
    () => {
      console.warn('[entabla] el navegador no permitió guardar el proyecto');
      useProjects.setState({ notice: 'not-saved' });
      return false;
    },
  );
  saving = result;
  return result;
}

/** El proyecto abierto listo para guardar, o `null` si no hay nada nuevo. */
function unsaved(): StoredProject | null {
  // La demostración no es un proyecto de la persona.
  if (useApp.getState().demo !== null) return null;
  const project = currentProject();
  const { id } = useProjects.getState();
  const data = serializeProject(project);
  if ((rev === null && isEmpty(project)) || written === id + data) return null;
  return { id, title: titleOf(project), tables: project.schema.tables.length, updatedAt: Date.now(), rev: crypto.randomUUID(), data };
}

interface Pending {
  readonly record: StoredProject;
  /** Revisiones sobre las que se puede escribir. */
  readonly known: readonly (string | null)[];
}

/** IndexedDB no termina si la página se cierra; `localStorage` escribe al momento. */
function keepPending(): void {
  const record = unsaved();
  if (!record) return;
  try {
    localStorage.setItem(PENDING + record.id, JSON.stringify({ record, known: [rev, writing] }));
  } catch {
    // No cabe: queda lo último guardado.
  }
}

/** Con `data`, solo si lo pendiente es eso mismo: puede haber algo más nuevo. */
function forgetPending(id: string, data?: string): void {
  try {
    const pending = localStorage.getItem(PENDING + id);
    if (!pending || (data !== undefined && (JSON.parse(pending) as Pending).record.data !== data)) return;
    localStorage.removeItem(PENDING + id);
  } catch {
    // Tampoco se pudo haber escrito.
  }
}

/** Termina de guardar lo que quedó pendiente al cerrar. */
async function recoverPending(): Promise<void> {
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(PENDING))) {
    const { record, known } = JSON.parse(localStorage.getItem(key) ?? '') as Pending;
    // Si otra pestaña lo cambió después, lo pendiente queda como copia.
    if (!(await putProject(record, known)) && (await getProject(record.id))?.data !== record.data) {
      await putProject({ ...record, id: crypto.randomUUID() }, []);
    }
    localStorage.removeItem(key);
  }
}

async function write(): Promise<void> {
  const record = unsaved();
  if (!record) return;
  const { id, data } = record;
  const next = record.rev;
  writing = next;
  const saved = await putProject(record, [rev]).finally(() => (writing = null));
  if (saved) {
    rev = next;
    written = id + data;
    forgetPending(id, data);
    return;
  }
  const other = await getProject(id);
  if (other?.data === data) {
    // Es lo mismo que hay aquí: no hace falta copiarlo.
    rev = other.rev;
    written = id + data;
    return;
  }
  // Otra pestaña cambió este proyecto: lo de aquí sigue en una copia y no se pierde ninguno.
  const copy = crypto.randomUUID();
  await putProject({ ...record, id: copy }, []);
  rev = next;
  written = copy + data;
  remember(copy);
  useProjects.setState({ id: copy, notice: 'copied' });
}

/** Cada pestaña vuelve a su proyecto; una nueva abre el último usado. */
function remember(id: string): void {
  try {
    sessionStorage.setItem(LAST, id);
    localStorage.setItem(LAST, id);
  } catch {
    // Al volver se abrirá el modificado más recientemente.
  }
}

function lastOpened(): string | null {
  try {
    return sessionStorage.getItem(LAST) ?? localStorage.getItem(LAST);
  } catch {
    return null;
  }
}

function legacyProject(): Project | null {
  try {
    const project = parseProject(localStorage.getItem(LEGACY) ?? '');
    return typeof project === 'string' || isEmpty(project) ? null : project;
  } catch {
    return null;
  }
}

function show(stored: StoredProject, project: Project): void {
  rev = stored.rev;
  written = stored.id + serializeProject(project);
  useProjects.setState({ id: stored.id });
  useApp.getState().open(project);
}

/** Al volver a esta pestaña, muestra lo que otra haya cambiado en el mismo proyecto. */
async function catchUp(): Promise<void> {
  const idle = () => timer === undefined && !useApp.getState().busy && !useProjects.getState().switching;
  const { id } = useProjects.getState();
  if (rev === null || !idle()) return;
  const stored = await getProject(id).catch(() => undefined);
  if (!stored || stored.rev === rev || !idle() || useProjects.getState().id !== id) return;
  const project = parseProject(stored.data);
  if (typeof project !== 'string') show(stored, project);
}

/** Abre lo último que se estaba haciendo y empieza a guardar. Devuelve si no había ningún proyecto. */
export async function startProjects(): Promise<boolean> {
  const legacy = legacyProject();
  let stored: StoredProject[] = [];
  await recoverPending().catch(() => undefined);
  const last = lastOpened();
  try {
    stored = await listProjects().catch(listProjects);
  } catch {
    // Sin IndexedDB se puede trabajar igual; si no había nada que abrir, el aviso sale al intentar guardar.
    if (last) useProjects.setState({ notice: 'not-opened' });
  }
  const found = last ? stored.find((p) => p.id === last) : stored[0];
  const project = found ? parseProject(found.data) : null;
  if (legacy) useApp.getState().open(legacy);
  else if (found && project && typeof project !== 'string') {
    show(found, project);
  } else if (found) useProjects.setState({ notice: 'not-opened' });
  remember(useProjects.getState().id);

  useApp.subscribe((s, before) => {
    if (s.demo !== null) return;
    const changed = (['name', 'schema', 'pins', 'turns', 'messages', 'versions', 'draft'] as const).some((k) => s[k] !== before[k]);
    if (changed) timer ??= setTimeout(() => void save(), SAVE_MS);
  });
  // Al cerrar o cambiar de pestaña no hay que esperar.
  const flush = () => timer !== undefined && void save();
  window.addEventListener('pagehide', () => {
    keepPending();
    flush();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      keepPending();
      flush();
    } else void catchUp();
  });

  // Lo guardado por la versión anterior se borra solo cuando ya está en su nuevo lugar.
  if (legacy && (await save())) localStorage.removeItem(LEGACY);
  return stored.length === 0 && !legacy;
}
