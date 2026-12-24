import type { Schema } from '../src/engine/types';
import { RECORDINGS } from '../src/recordings';
import { build, random, randomLines } from './helpers';

const long = 'tabla_con_un_nombre_larguisimo_que_casi_llega_al_limite_de';

const TYPES = `smallint|integer|int4|bigint|serial|bigserial|numeric|numeric(12, 2)|decimal(8,3)|real|double precision|float8
money|varchar|varchar(20)|character varying(30)|char(3)|text|bytea|timestamp|timestamp(3) with time zone|timestamptz
datetime|date|time|time with time zone|interval|boolean|bool|uuid|json|jsonb|xml|inet|cidr|macaddr|bit(4)|varbit(5)
text[]|integer[]|varchar(20000)|tsvector|point`.split(/[|\n]/);

/** Esquemas que ejercitan cada caso delicado de los exportadores. */
export const SCHEMAS: Readonly<Record<string, Schema>> = {
  clinica: build(RECORDINGS[0]?.text ?? ''),
  tienda: build(RECORDINGS[1]?.text ?? ''),
  ciclo: build('REF a.b_id > b.id\nREF b.a_id > a.id\nREF a.padre_id > a.id'),
  clave_compuesta: build(
    'COL m.a_id bigint PK\nREF m.a_id > a.id\nCOL m.b_id bigint PK UQ\nREF m.b_id > b.id\nCOL n.m_a bigint\nREF n.m_a > m.a_id\nREF n.m_b > m.b_id',
  ),
  nombres_largos: build(
    `REF ${long}.columna_tambien_muy_larga_uno > b.id\nREF ${long}.columna_tambien_muy_larga_dos > b.id\nREF a_b.c > b.id\nREF a.b_c > b.id`,
  ),
  tipos: build(['COL t.id bigint PK', ...TYPES.map((type, i) => `COL t.c${i} ${type}`)].join('\n')),
  claves_de_texto: build(
    'COL a.correo text PK\nCOL b.id bigserial PK\nREF b.correo > a.correo\nCOL b.ficha json UQ\nCOL b.largo varchar(2000) UQ\nCOL c.x varchar(255) PK\nCOL c.y varchar(255) PK\nCOL c.z text PK\nCOL c.w varchar(255) PK',
  ),
  relaciones_invalidas: build(
    'COL a.id bigint PK\nCOL a.otro text\nREF b.otro > a.otro\nCOL c.a_id uuid\nREF c.a_id > a.id',
  ),
  uno_a_uno: build('COL a.id bigint PK\nCOL b.a_id bigint PK\nREF b.a_id > a.id\nCOL c.a_id bigint UQ\nREF c.a_id > a.id'),
  tabla_vacia: build('TABLE vacia\nTABLE select\nCOL order.group integer PK'),
  sin_tablas: build(''),
};

/** Esquemas aleatorios, siempre los mismos. */
export const randomSchemas = (count: number): Schema[] =>
  Array.from({ length: count }, (_, i) => build(randomLines(random(1000 + i), 40).join('\n')));
