"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Returns the live microphone loudness (0–1) while `active` is true, via Web Audio
 * AnalyserNode. If permission is denied or the API is unavailable, it stays at 0 —
 * callers fall back to the simulated equalizer. Cleans up the stream on stop.
 */
export function useMicLevel(active: boolean): number {
  const [level, setLevel] = useState(0);
  const raf = useRef<number>(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new Ctx();
        ctxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          // Normalise and lightly boost so speech is visible.
          const avg = Math.min(1, (sum / data.length / 255) * 2.2);
          setLevel(avg);
          raf.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setLevel(0); // denied / unavailable → fallback to simulated visuals
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      ctxRef.current?.close().catch(() => {});
    };
  }, [active]);

  return active ? level : 0;
}
