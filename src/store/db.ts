/** Proyectos en IndexedDB. Solo guarda y lee; el contenido lo interpreta `project.ts`. */

export interface StoredProject {
  readonly id: string;
  /** Nombre para la lista, ya resuelto. */
  readonly title: string;
  readonly tables: number;
  readonly updatedAt: number;
  /** Cambia con cada guardado: así se nota si otra pestaña escribió en medio. */
  readonly rev: string;
  /** El proyecto, con el mismo formato que el archivo exportado. */
  readonly data: string;
}

const STORE = 'projects';
/** A veces el navegador deja una operación colgada en vez de fallar: pasado este tiempo se da por fallida. */
const LIMIT_MS = 4000;

let connection: Promise<IDBDatabase> | null = null;

function connect(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('entabla', 1);
    const timer = setTimeout(() => reject(new Error('IndexedDB no responde')), LIMIT_MS);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      // Si el navegador la cierra, la próxima operación vuelve a abrirla.
      db.onclose = () => (connection = null);
      db.onversionchange = () => {
        db.close();
        connection = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error ?? new Error('IndexedDB no está disponible'));
    };
  }).catch((error: unknown) => {
    connection = null;
    throw error;
  });
  return connection;
}

/** Ejecuta `work` en una transacción y espera a que quede escrita. */
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await connect();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let result: T;
    const timer = setTimeout(() => {
      // Cancelarla asegura que no se escriba más tarde, y la próxima usará una conexión nueva.
      tx.abort();
      db.close();
      connection = null;
    }, LIMIT_MS);
    tx.oncomplete = () => {
      clearTimeout(timer);
      resolve(result);
    };
    tx.onabort = () => {
      clearTimeout(timer);
      reject(tx.error ?? new Error('IndexedDB canceló la operación'));
    };
    work(tx.objectStore(STORE), (value) => (result = value));
  });
}

export async function listProjects(): Promise<StoredProject[]> {
  const all = await run<StoredProject[]>('readonly', (store, done) => {
    const request = store.getAll() as IDBRequest<StoredProject[]>;
    request.onsuccess = () => done(request.result);
  });
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const getProject = (id: string): Promise<StoredProject | undefined> =>
  run('readonly', (store, done) => {
    const request = store.get(id) as IDBRequest<StoredProject | undefined>;
    request.onsuccess = () => done(request.result);
  });

/**
 * Guarda solo si nadie más lo cambió: su revisión debe ser una de `known`. Devuelve `false` si otra pestaña lo hizo;
 * leer y escribir van en la misma transacción para que no se cuele nada en medio.
 */
export const putProject = (project: StoredProject, known: readonly (string | null)[]): Promise<boolean> =>
  run('readwrite', (store, done) => {
    const request = store.get(project.id) as IDBRequest<StoredProject | undefined>;
    request.onsuccess = () => {
      const free = !request.result || known.includes(request.result.rev);
      if (free) store.put(project);
      done(free);
    };
  });

export const deleteProject = (id: string): Promise<void> => run('readwrite', (store) => void store.delete(id));
