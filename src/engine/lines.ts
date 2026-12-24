export interface LineSplitter {
  /** Recibe un fragmento del stream y devuelve las líneas que quedaron completas. */
  push(chunk: string): string[];
  /** Cierre normal: devuelve la última línea, que puede llegar sin salto de línea. */
  end(): string[];
  /** Cierre a medias (cancelado o cortado): descarta la línea incompleta. */
  discard(): void;
}

export function createLineSplitter(): LineSplitter {
  let rest = '';
  return {
    push(chunk) {
      const parts = (rest + chunk).split('\n');
      rest = parts.pop() ?? '';
      return parts.map((l) => l.trim()).filter(Boolean);
    },
    end() {
      const last = rest.trim();
      rest = '';
      return last ? [last] : [];
    },
    discard() {
      rest = '';
    },
  };
}
