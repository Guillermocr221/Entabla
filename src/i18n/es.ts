import type { Warning } from '../engine/exporters';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Todos los textos de la interfaz. Otro idioma debe cumplir el tipo `Messages`. */
export const es = {
  appName: 'Entabla',
  tagline: 'Conversa tu base de datos',
  undo: 'Deshacer',
  redo: 'Rehacer',
  blank: 'En blanco',
  viewSql: 'Ver SQL',
  zoomIn: 'Acercar',
  zoomOut: 'Alejar',
  fit: 'Encuadrar',
  tidy: 'Ordenar',
  diagram: 'Diagrama de tablas y relaciones',
  conversation: 'Conversación',
  statusIdle: 'Listo',
  statusDrawing: 'Dibujando',
  emptyConversation: 'Aquí aparecerá lo que Claude vaya diciendo.',
  emptyCanvas: 'Lienzo en blanco',
  summary: (tables: number, refs: number) =>
    `${plural(tables, 'tabla', 'tablas')}, ${plural(refs, 'relación', 'relaciones')}`,
  newName: 'Nuevo nombre',
  exportTitle: 'Esquema exportado',
  format: 'Formato',
  copy: 'Copiar',
  copied: 'Copiado',
  copyFailed: 'No se pudo copiar',
  download: 'Descargar',
  close: 'Cerrar',
  noTables: 'Aún no hay tablas',
  warnings: (n: number) => plural(n, 'aviso', 'avisos'),
  fileName: 'esquema',
  dev: {
    title: 'Desarrollo: turnos grabados',
    recordings: { clinic: 'Reproducir clínica', store: 'Reproducir tienda' },
  },
  warning(w: Warning): string {
    switch (w.code) {
      case 'fk-not-unique':
        return `Relación omitida: ${w.refTable}.${w.refColumn} no es única, así que ${w.table}.${w.column} no puede apuntar a ella.`;
      case 'fk-composite-key':
        return `Relación omitida: ${w.refTable}.${w.refColumn} es solo una parte de la clave primaria, así que ${w.table}.${w.column} no puede apuntar a ella.`;
      case 'fk-type-mismatch':
        return `Relación omitida: ${w.table}.${w.column} y ${w.refTable}.${w.refColumn} tienen tipos distintos.`;
      case 'empty-table':
        return `Tabla omitida: ${w.table} no tiene columnas.`;
      case 'unknown-type':
        return `Tipo no reconocido en ${w.table}.${w.column}: ${w.type}. Se exporta tal cual.`;
      case 'type-changed':
        return `${w.table}.${w.column} pasa de ${w.type} a ${w.to}.`;
      case 'timezone-lost':
        return 'MySQL guarda las fechas sin zona horaria.';
    }
  },
};

export type Messages = typeof es;
