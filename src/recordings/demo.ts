import type { Lang } from '../i18n';
import { clinic } from './index';

/** Conversación grabada que se muestra a quien abre la app sin clave. */
export const DEMO: Record<Lang, readonly { readonly user: string; readonly text: string }[]> = {
  es: [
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
  ],
  en: [
    {
      user: 'I need a database for a veterinary clinic',
      text: `SAY I'll start with the owners and their pets, and then connect the appointments with the vet.
TABLE owner
COL owner.id bigint PK
COL owner.name varchar(120) NN
COL owner.phone varchar(20)
TABLE vet
COL vet.id bigint PK
COL vet.name varchar(120) NN
COL vet.license_number varchar(20) UQ
TABLE pet
COL pet.id bigint PK
COL pet.owner_id bigint NN
REF pet.owner_id > owner.id
COL pet.name varchar(80) NN
COL pet.species varchar(40)
TABLE appointment
COL appointment.id bigint PK
COL appointment.pet_id bigint NN
REF appointment.pet_id > pet.id
COL appointment.vet_id bigint NN
REF appointment.vet_id > vet.id
COL appointment.scheduled_at timestamptz NN
COL appointment.reason text
ASK Do you also want to keep each pet's vaccination history?`,
    },
    {
      user: 'Yes, and I want to know when the next dose is due',
      text: `SAY I'm adding the vaccines and a record of every dose given.
TABLE vaccine
COL vaccine.id bigint PK
COL vaccine.name varchar(80) NN UQ
TABLE dose
COL dose.id bigint PK
COL dose.pet_id bigint NN
REF dose.pet_id > pet.id
COL dose.vaccine_id bigint NN
REF dose.vaccine_id > vaccine.id
COL dose.given_on date NN
COL dose.next_due date
ASK Can an owner have more than one phone number?`,
    },
    {
      user: 'Yes, several per person',
      text: `SAY Then I'll move the phone numbers to their own table.
TABLE phone
COL phone.id bigint PK
COL phone.owner_id bigint NN
REF phone.owner_id > owner.id
COL phone.number varchar(20) NN
DROP owner.phone
ASK Shall we continue with the treatments given at each appointment?`,
    },
  ],
};
