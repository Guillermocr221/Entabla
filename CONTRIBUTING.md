# Contribuir a Entabla

Gracias por tu interés. Puedes escribir en español o en inglés. *Issues and pull requests in English are welcome.*

Para un cambio grande, abre antes un issue: así acordamos el enfoque y no trabajas en balde. Nunca incluyas una clave de la API, ni en el código ni en un issue.

## Preparar el entorno

Necesitas Node.js 22.12 o posterior. Docker solo hace falta para las pruebas de SQL.

```bash
npm install
npm run dev
```

En desarrollo aparece **Desarrollo: turnos grabados**, que dibuja una respuesta de ejemplo sin clave ni gasto.

| Comando | Qué comprueba |
|---|---|
| `npm run typecheck` | Tipos |
| `npm run lint` | Estilo y errores comunes |
| `npm test` | Lógica: intérprete, orden, exportadores, conversación, voz y proyectos |
| `npm run test:e2e` | La app en un navegador. La primera vez: `npx playwright install chromium` |
| `npm run test:sql` | El SQL exportado en PostgreSQL y MySQL reales. Antes: `npm run db:up`; al terminar: `npm run db:down` |

Ninguna prueba llama a la API de Claude: usan respuestas grabadas.

## Cómo está hecha

Entabla es un sitio estático con React y TypeScript. No hay servidor.

| Carpeta | Contenido |
|---|---|
| `src/engine` | El motor: intérprete, cola de dibujo, historial, orden automático y exportadores. No importa React |
| `src/ai` | Instrucciones para Claude, armado de cada pedido y proveedor del modelo |
| `src/voice` | Dictado, lectura en voz alta y descarte del eco |
| `src/store` | Estado de la app, clave, ajustes y proyectos guardados |
| `src/components` | Interfaz, diagrama y nube de partículas |
| `src/i18n` | Todos los textos, un archivo por idioma |
| `src/recordings` | Respuestas grabadas para la demostración y las pruebas |

### Un turno, de principio a fin

1. `src/ai/conversation.ts` arma el pedido con las reglas, los últimos turnos, el esquema actual y el mensaje.
2. El proveedor (`src/ai/provider.ts`) entrega la respuesta de Claude en streaming.
3. `src/engine/lines.ts` separa el texto en líneas completas.
4. `src/engine/queue.ts` aplica un comando a la vez, con pausas cortas para que se vea el dibujo.
5. `src/engine/interpreter.ts` convierte cada línea en un esquema nuevo y una lista de cambios. Es una función pura.
6. El estado se actualiza y la interfaz dibuja. Todo el turno queda como un solo paso de deshacer.

### Los comandos

Claude responde solo con texto plano, un comando por línea. No es un JSON único porque habría que esperar al final para dibujar.

```
SAY <frase breve que se lee en voz alta>
TABLE <tabla>
COL <tabla>.<columna> <tipo PostgreSQL> [PK] [NN] [UQ]
REF <tabla>.<columna> > <tabla>.<columna>
UNREF <tabla>.<columna>
DROP <tabla>             | DROP <tabla>.<columna>
RENAME <tabla> > <nuevo> | RENAME <tabla>.<columna> > <nuevo>
CLEAR
ASK <una sola pregunta corta, opcional>
```

- El tipo puede llevar espacios (`double precision`). `PK`, `NN` y `UQ` se leen desde el final de la línea.
- `COL` sobre una columna que ya existe la reemplaza.
- `COL` y `REF` crean la tabla que falte, y `REF` también la columna.
- Cada columna tiene como máximo una relación saliente: un `REF` nuevo reemplaza al anterior.
- `DROP` y `RENAME` actualizan las relaciones.
- Los nombres quedan en minúsculas, sin tildes ni ñ, solo con `[a-z0-9_]` y hasta 60 caracteres.
- Una línea desconocida se ignora y se registra en la consola. Nunca rompe el turno.

## Agregar un formato de exportación

Cada formato es un módulo que cumple la interfaz `Exporter` de `src/engine/exporters/types.ts`. Este ejemplo exporta a Mermaid.

1. Crea `src/engine/exporters/mermaid.ts`:

   ```ts
   import { parsePgType } from './pgTypes';
   import type { Exporter } from './types';

   export const mermaid: Exporter = {
     id: 'mermaid',
     label: 'Mermaid',
     extension: 'mmd',
     export(schema) {
       const tables = schema.tables.map((table) => {
         const columns = table.columns.map((c) => `    ${parsePgType(c.type).base.replaceAll(' ', '_')} ${c.name}${c.pk ? ' PK' : ''}`);
         return [`  ${table.name} {`, ...columns, '  }'].join('\n');
       });
       const refs = schema.refs.map((r) => `  ${r.refTable} ||--o{ ${r.table} : ${r.column}`);
       return { text: tables.length ? `${['erDiagram', ...tables, ...refs].join('\n')}\n` : '', warnings: [] };
     },
   };
   ```

2. Agrégalo a la lista `EXPORTERS` de `src/engine/exporters/index.ts`. La interfaz lo muestra sola.
3. Escribe sus pruebas en `tests/unit/exporters.test.ts`. `tests/schemas.ts` trae esquemas difíciles: ciclos, claves compuestas, relaciones imposibles y otros generados al azar.

Ten en cuenta:

- Sin tablas, `text` debe ser una cadena vacía.
- Si el formato no admite algo, no lo omitas en silencio: agrega un aviso a `warnings`. Uno nuevo se declara en `Warning` y se redacta en cada archivo de `src/i18n`.
- `parsePgType` separa el tipo de PostgreSQL en nombre, argumentos y arreglo, y resuelve sus sinónimos.
- Para un dialecto de SQL, parte de `sql.ts`, como hacen `postgres.ts` y `mysql.ts`.

## Agregar un idioma

1. Copia `src/i18n/en.ts` y traduce los textos.
2. Agrégalo a `LANGUAGES` en `src/i18n/index.ts`.
3. Ejecuta `npm run typecheck`: señala lo que falta, como las instrucciones para Claude (`src/ai/rules.ts`), la demostración y el país por defecto del dictado.

## Antes de enviar un cambio

- Haz un cambio por pull request, con pruebas si toca la lógica.
- Los textos visibles van en `src/i18n`, en todos los idiomas.
- Si cambia lo que se ve, revísalo en 1280 px y 390 px, y con el teclado.
- Todo nombre que venga de Claude o de un archivo se muestra como texto, nunca como HTML.
- Las dependencias nuevas necesitan una licencia compatible con MIT.
- Nada de analítica, scripts de terceros ni letras remotas: la política de seguridad de `vite.config.ts` los bloquea.

## Ideas abiertas

- Importar un SQL existente.
- Exportar a Prisma o a migraciones de Laravel.
- Otros proveedores de modelos. Basta con implementar `ModelProvider` y elegirlo en Ajustes.
- Modelos locales con Ollama. Habría que permitir `localhost` en la política de seguridad, explicar cómo autorizar el origen de la app y medir antes, con los turnos grabados, qué modelos respetan los comandos.
- Dictado y voz que corran en el propio navegador, detrás de `SpeechInput` y `SpeechOutput`.
