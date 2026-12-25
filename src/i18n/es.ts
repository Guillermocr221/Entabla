import type { ModelId } from '../ai/models';
import type { ModelErrorCode } from '../ai/provider';
import type { Warning } from '../engine/exporters';
import type { ProjectNotice } from '../store/projects';
import type { VoiceState } from '../voice/controller';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const models: Record<ModelId, { name: string; hint: string }> = {
  'claude-sonnet-5-6': { name: 'Sonnet 5.6', hint: 'equilibrado' },
  'claude-opus-5-6': { name: 'Opus 5.6', hint: 'diseños difíciles' },
  'claude-haiku-5-5': { name: 'Haiku 5.5', hint: 'respuesta más rápida' },
};

const errors: Record<ModelErrorCode | 'key-in-message', string> = {
  'invalid-key': 'Claude no aceptó la clave. Puede estar mal copiada, vencida o borrada, o tu organización no permite usarla desde el navegador.',
  forbidden: 'Tu clave no tiene permiso para usar este modelo. Elige otro en Ajustes o revisa la clave en la consola de Claude.',
  'no-credit': 'Tu cuenta de la API no tiene saldo. Recárgala en la consola de Claude y vuelve a enviarlo.',
  'rate-limit': 'Llegaste al límite de uso de la API. Espera un momento y vuelve a enviarlo.',
  'spend-limit': 'Tu cuenta llegó a su límite de gasto. Revísalo en la consola de Claude.',
  rejected: 'La API rechazó el pedido. Suele pasar cuando se acaba el saldo o la clave llega a su límite de gasto. Revísalo en la consola de Claude.',
  overloaded: 'Claude está saturado o con problemas. Espera unos segundos y vuelve a enviarlo.',
  network: 'Se perdió la conexión con Claude. Revisa tu internet y vuelve a enviarlo.',
  'cut-off': 'La respuesta se cortó por ser muy larga. Pide menos cambios por turno.',
  refused: 'Claude no quiso responder a eso. Prueba con otras palabras.',
  unreadable: 'Claude respondió algo que la app no pudo dibujar. Vuelve a enviarlo o cambia las palabras.',
  unknown: 'Algo falló al hablar con Claude. Vuelve a enviarlo.',
  'key-in-message': 'Eso parece tu clave de la API, así que no se envió. Ponla en Ajustes, no en el mensaje.',
};

const notices: Record<NonNullable<VoiceState['notice']>, string> = {
  'not-allowed': 'El micrófono no tiene permiso. Actívalo en los permisos del sitio o sigue por escrito.',
  'no-microphone': 'No se encontró ningún micrófono. Puedes seguir por escrito.',
  service: 'El servicio de dictado de tu navegador no responde. Prueba otra vez o sigue por escrito.',
  unknown: 'No se pudo usar el micrófono. Prueba otra vez o sigue por escrito.',
  'no-text': 'Tu navegador te oyó, pero no devolvió ningún texto. Prueba otra vez o sigue por escrito.',
  idle: 'Cerré el micrófono porque llevabas un rato sin hablar. Púlsalo para seguir.',
  hidden: 'Cerré el micrófono porque cambiaste de pestaña. Púlsalo para seguir.',
};

const projectNotices: Record<ProjectNotice, string> = {
  'not-a-project': 'Ese archivo no es un proyecto de Entabla.',
  newer: 'Ese proyecto se hizo con una versión más nueva de Entabla. Recarga la página y prueba otra vez.',
  'too-big': 'Ese archivo es demasiado grande para ser un proyecto de Entabla.',
  'not-opened': 'No se pudo abrir el proyecto guardado. Recarga la página y prueba otra vez.',
  'not-saved': 'El navegador no permitió guardar los cambios. Descarga el proyecto para no perderlo.',
  copied: 'Este proyecto cambió en otra pestaña. Lo que hiciste aquí sigue en una copia, y el otro quedó intacto.',
};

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
  statusThinking: 'Pensando',
  statusDrawing: 'Dibujando',
  statusListening: 'Escuchando',
  statusSpeaking: 'Hablando',
  hintOpening: 'Abriendo el micrófono',
  hintOpen: 'Habla cuando quieras',
  hintQueued: 'Lo envío al terminar este cambio',
  hintInterrupt: 'Habla para interrumpir',
  hintListening: 'Haz una pausa y lo envío',
  hintSpeaking: 'Esc para callar la voz',
  hintSpeakingTouch: 'Toca el micrófono para interrumpir',
  hintEmpty: 'Cuéntame qué quieres modelar',
  hintNext: '¿Qué cambiamos?',
  hintThinking: 'Leyendo el pedido',
  hintDrawing: 'Los cambios aparecen en el diagrama',
  message: 'Tu mensaje',
  messagePlaceholder: 'Di o escribe un cambio',
  messagePlaceholderTyped: 'Escribe un cambio',
  send: 'Enviar',
  stop: 'Parar',
  stopped: 'Detuviste la respuesta.',
  suggestions: [
    'Una tienda online con pedidos y pagos',
    'Un sistema de reservas para un hotel',
    'Un curso en línea con alumnos y lecciones',
  ],
  errors,
  models,
  demo: {
    title: 'Demostración grabada',
    text: 'Estas respuestas son grabadas: Claude no está conectado.',
    next: 'Siguiente turno',
    again: 'Repetir',
    connect: 'Usar mi clave',
  },
  voice: {
    talk: 'Hablar',
    finish: 'Cerrar el micrófono',
    replies: 'Responder con voz',
    shortcut: 'Barra espaciadora para hablar',
    noDictationBrave: 'Brave no permite dictar. Escribe tus pedidos, o abre Entabla en Chrome o Edge para hablar.',
    noDictation: 'Este navegador no permite dictar. Escribe tus pedidos, o usa Chrome, Edge o Safari para hablar.',
    noOutput: {
      'no-voice': 'Este equipo no tiene una voz en español, así que las respuestas solo se muestran escritas.',
      unsupported: 'Este navegador no puede leer las respuestas en voz alta.',
    },
    notices,
    consentTitle: 'Antes de usar el micrófono',
    consentText: 'Tu navegador convierte la voz en texto. Algunos, como Chrome, envían el audio a su propio servicio para hacerlo.',
    consentOpen: 'El micrófono queda abierto durante la conversación, hasta que lo pulses otra vez o cambies de pestaña.',
    consentLocal: 'Entabla no graba ni recibe el audio: solo usa el texto, que se envía a Claude.',
    consentYes: 'Usar el micrófono',
    consentNo: 'Seguir por escrito',
  },
  opening: 'Abriendo tu proyecto…',
  projects: {
    title: 'Proyectos',
    demo: 'demostración',
    untitled: 'Proyecto sin nombre',
    name: 'Nombre del proyecto',
    create: 'Nuevo proyecto',
    import: 'Abrir archivo',
    export: 'Descargar proyecto',
    others: 'Otros proyectos',
    saved: 'Proyectos guardados',
    versions: 'Versiones de este proyecto',
    isCurrent: 'Actual',
    restore: 'Volver a esta',
    restoreVersion: (label: string) => `Volver a esta versión: ${label}`,
    remove: 'Eliminar',
    removeNamed: (title: string) => `Eliminar ${title}`,
    removeConfirm: 'Eliminar para siempre',
    where: 'Los proyectos se guardan solo en este navegador. Descárgalos para tener una copia o abrirlos en otro equipo; el archivo nunca incluye tu clave.',
    notices: projectNotices,
  },
  noKey: 'Falta tu clave de Claude para seguir conversando.',
  settings: 'Ajustes',
  language: 'Idioma (Language)',
  key: {
    title: 'Tu clave de Claude',
    intro: 'Entabla es gratis y no tiene servidor. Usa tu propia clave de la API, y cada turno consume saldo de tu cuenta.',
    advice: 'Crea una clave exclusiva para Entabla, en un espacio de trabajo con límite de gasto.',
    console: 'Crear una clave en la consola de Claude',
    label: 'Clave de la API',
    invalid: 'Esa clave no tiene el formato esperado. Empieza con «sk-ant-».',
    remember: 'Guardarla en este equipo',
    rememberHint: 'Si no lo marcas, se borra al cerrar la pestaña. No lo marques en un equipo compartido.',
    privacy: 'La clave y tus mensajes van directo de tu navegador a la API de Claude.',
    connect: 'Conectar',
    connectedTab: 'Clave conectada. Se borra al cerrar esta pestaña.',
    connectedDevice: 'Clave conectada y guardada en este equipo.',
    forget: 'Borrar la clave',
  },
  model: 'Modelo',
  tokens: 'Tokens de esta sesión',
  tables: (count: number) => plural(count, 'tabla', 'tablas'),
  date: (at: number) => new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(at),
  tokenCount: (input: number, output: number) =>
    `${input.toLocaleString('es')} de entrada, ${output.toLocaleString('es')} de salida`,
  emptyCanvas: 'Lienzo en blanco',
  summary: (tables: number, refs: number) =>
    `${plural(tables, 'tabla', 'tablas')}, ${plural(refs, 'relación', 'relaciones')}`,
  newName: 'Nuevo nombre',
  renameNamed: (name: string) => `Renombrar ${name}`,
  tableHelp: 'Intro cambia el nombre. Las flechas arriba y abajo recorren las columnas. Mayúsculas y una flecha mueven la tabla.',
  nullable: 'admite nulos',
  pointsTo: (target: string) => `apunta a ${target}`,
  edge: (from: string, to: string) => `${from} apunta a ${to}`,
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
