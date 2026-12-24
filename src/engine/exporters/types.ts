import type { Schema } from '../types';

/** Algo que el formato de destino no admite tal cual. La interfaz lo traduce a texto. */
export type Warning =
  | {
      readonly code: 'fk-not-unique' | 'fk-composite-key' | 'fk-type-mismatch';
      readonly table: string;
      readonly column: string;
      readonly refTable: string;
      readonly refColumn: string;
    }
  | { readonly code: 'empty-table'; readonly table: string }
  | { readonly code: 'unknown-type'; readonly table: string; readonly column: string; readonly type: string }
  | {
      readonly code: 'type-changed';
      readonly table: string;
      readonly column: string;
      readonly type: string;
      readonly to: string;
    }
  | { readonly code: 'timezone-lost' };

export interface ExportResult {
  readonly text: string;
  readonly warnings: readonly Warning[];
}

/** Cada formato es un módulo independiente que cumple esta interfaz. */
export interface Exporter {
  readonly id: string;
  readonly label: string;
  /** Extensión del archivo descargado, sin punto. */
  readonly extension: string;
  /** `describe` redacta los avisos que se escriben como comentario dentro del archivo. */
  export(schema: Schema, describe: (warning: Warning) => string): ExportResult;
}
