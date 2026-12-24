import { dbml } from './dbml';
import { mysql } from './mysql';
import { postgres } from './postgres';
import type { Exporter } from './types';

/** Para sumar un formato: crea su módulo y agrégalo a esta lista. */
export const EXPORTERS: readonly Exporter[] = [postgres, mysql, dbml];

export type { Exporter, ExportResult, Warning } from './types';
