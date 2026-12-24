import { clinic } from './index';

/** Conversación grabada que se muestra a quien abre la app sin clave. */
export const DEMO: readonly { readonly user: string; readonly text: string }[] = [
  { user: 'Necesito la base de datos de una clínica veterinaria', text: clinic },
  {
    user: 'Sí, y quiero saber cuándo toca la próxima dosis',
    text: `SAY Agrego las vacunas y el registro de cada dosis aplicada.
TABLE vacuna
COL vacuna.id bigint PK
COL vacuna.nombre varchar(80) NN UQ
TABLE dosis
COL dosis.id bigint PK
COL dosis.mascota_id bigint NN
REF dosis.mascota_id > mascota.id
COL dosis.vacuna_id bigint NN
REF dosis.vacuna_id > vacuna.id
COL dosis.aplicada date NN
COL dosis.proxima date
ASK ¿Un propietario puede tener varios teléfonos?`,
  },
  {
    user: 'Sí, varios por persona',
    text: `SAY Entonces paso los teléfonos a su propia tabla.
TABLE telefono
COL telefono.id bigint PK
COL telefono.propietario_id bigint NN
REF telefono.propietario_id > propietario.id
COL telefono.numero varchar(20) NN
DROP propietario.telefono
ASK ¿Seguimos con los tratamientos de cada cita?`,
  },
];
