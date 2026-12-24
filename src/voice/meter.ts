import type { VolumeMeter } from './types';

/** Lleva una voz normal cerca de 1. */
const GAIN = 7;

/**
 * Mide el volumen real del micrófono. El audio se analiza en el navegador: no se graba ni se envía.
 * `null` donde abrir el micrófono dos veces cortaría el dictado: móviles y Safari.
 */
export function createVolumeMeter(): VolumeMeter | null {
  const { userAgent } = navigator;
  const conflicts = /Android|iPhone|iPad|Mobile/i.test(userAgent) || !/Chrome\//.test(userAgent);
  if (conflicts || !navigator.mediaDevices || !('AudioContext' in window)) return null;

  let session: { analyser?: AnalyserNode; close?: () => void } | null = null;
  const samples = new Uint8Array(512);

  return {
    start() {
      const mine: NonNullable<typeof session> = {};
      session?.close?.();
      session = mine;
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          const release = () => stream.getTracks().forEach((track) => track.stop());
          // Pudo cerrarse mientras se pedía el micrófono.
          if (session !== mine) return release();
          const context = new AudioContext();
          mine.close = () => {
            release();
            void context.close();
          };
          const analyser = context.createAnalyser();
          analyser.fftSize = samples.length;
          context.createMediaStreamSource(stream).connect(analyser);
          mine.analyser = analyser;
        })
        // Sin medición, la nube reacciona a las palabras reconocidas.
        .catch(() => undefined);
    },
    stop() {
      session?.close?.();
      session = null;
    },
    level() {
      const analyser = session?.analyser;
      if (!analyser) return null;
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += ((s - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(sum / samples.length) * GAIN);
    },
  };
}
