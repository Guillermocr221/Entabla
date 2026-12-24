/** Turnos grabados con el formato real de las respuestas. Los usan las pruebas y el botón de desarrollo. */
export interface Recording {
  readonly id: 'clinic' | 'store';
  readonly text: string;
}

export const clinic = `SAY Empiezo por los dueños y sus mascotas, y luego conecto las citas con el veterinario.
TABLE propietario
COL propietario.id bigint PK
COL propietario.nombre varchar(120) NN
COL propietario.telefono varchar(20)
TABLE veterinario
COL veterinario.id bigint PK
COL veterinario.nombre varchar(120) NN
COL veterinario.colegiatura varchar(20) UQ
TABLE mascota
COL mascota.id bigint PK
COL mascota.propietario_id bigint NN
REF mascota.propietario_id > propietario.id
COL mascota.nombre varchar(80) NN
COL mascota.especie varchar(40)
TABLE cita
COL cita.id bigint PK
COL cita.mascota_id bigint NN
REF cita.mascota_id > mascota.id
COL cita.veterinario_id bigint NN
REF cita.veterinario_id > veterinario.id
COL cita.fecha timestamptz NN
COL cita.motivo text
ASK ¿Quieres llevar también el historial de vacunas de cada mascota?`;

/** Usa todos los comandos del protocolo, incluidos los que corrigen algo ya dibujado. */
const store = `SAY Dejo la clínica y dibujo el núcleo de una tienda.
CLEAR
TABLE cliente
COL cliente.id bigint PK
COL cliente.correo varchar(120) NN UQ
COL cliente.apodo varchar(40)
TABLE categoria
COL categoria.id bigint PK
COL categoria.nombre varchar(80) NN
COL categoria.padre_id bigint
REF categoria.padre_id > categoria.id
TABLE articulo
COL articulo.id bigint PK
COL articulo.categoria_id bigint
REF articulo.categoria_id > categoria.id
COL articulo.nombre varchar(120) NN
COL articulo.precio numeric(10,2) NN
COL articulo.atributos jsonb
TABLE pedido
COL pedido.id bigint PK
COL pedido.cliente_id bigint NN
REF pedido.cliente_id > cliente.id
COL pedido.creado timestamptz NN
COL pedido.pagado boolean NN
COL pedido.vendedor_id bigint
REF pedido.vendedor_id > vendedor.id
TABLE pedido_articulo
COL pedido_articulo.pedido_id bigint PK
REF pedido_articulo.pedido_id > pedido.id
COL pedido_articulo.articulo_id bigint PK
REF pedido_articulo.articulo_id > articulo.id
COL pedido_articulo.cantidad integer NN
SAY Ajusto algunos detalles: el precio, los nombres y lo que sobra.
COL articulo.precio numeric(12, 2) NN
RENAME articulo > producto
RENAME pedido_articulo.articulo_id > producto_id
RENAME pedido_articulo > pedido_detalle
UNREF pedido.vendedor_id
DROP pedido.vendedor_id
DROP vendedor
DROP cliente.apodo
ASK ¿Un pedido puede pagarse en varias partes?`;

export const RECORDINGS: readonly Recording[] = [
  { id: 'clinic', text: clinic },
  { id: 'store', text: store },
];
