"use client";

import { Mic, MicOff, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export type OrbState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking";

const META: Record<OrbState, { labelKey: string; ring: string; glow: string }> = {
  idle: { labelKey: "orbIdle", ring: "border-line", glow: "" },
  connecting: { labelKey: "orbConnecting", ring: "border-amber/40", glow: "" },
  listening: { labelKey: "orbListening", ring: "border-emerald/50", glow: "shadow-[0_0_60px_-12px_rgba(22,163,74,0.5)]" },
  thinking: { labelKey: "orbThinking", ring: "border-amber/50", glow: "shadow-[0_0_60px_-12px_rgba(245,158,11,0.5)]" },
  speaking: { labelKey: "orbSpeaking", ring: "border-brand/40", glow: "shadow-[0_0_70px_-10px_rgba(30,58,47,0.45)]" },
};

export function MicOrb({
  state,
  muted = false,
  level = 0,
  size = "lg",
  hideLabel = false,
}: {
  state: OrbState;
  muted?: boolean;
  /** Live mic loudness 0–1 (drives the listening waveform when > 0). */
  level?: number;
  /** "sm" renders a compact orb for the screen-share presence PiP. */
  size?: "sm" | "lg";
  hideLabel?: boolean;
}) {
  const t = useTranslations("tutor");
  const m = META[state];
  const active = state === "listening" || state === "speaking";
  const reactive = state === "listening" && !muted && level > 0.04;
  const sm = size === "sm";
  const core = sm ? "h-16 w-16 border" : "h-44 w-44 border-2";
  const ripple = sm ? "h-16 w-16" : "h-44 w-44";
  const icon = sm ? "h-5 w-5" : "h-9 w-9";

  return (
    <div className="relative grid place-items-center">
      {/* ripples — skipped on the compact PiP to keep it tidy */}
      {active && !sm && (
        <>
          <span
            className={cn(
              "absolute rounded-full border animate-ripple",
              ripple,
              state === "listening" ? "border-emerald/40" : "border-brand/30"
            )}
          />
          <span
            className={cn(
              "absolute rounded-full border animate-ripple",
              ripple,
              state === "listening" ? "border-emerald/30" : "border-brand/20"
            )}
            style={{ animationDelay: "1.2s" }}
          />
        </>
      )}

      {/* core */}
      <div
        className={cn(
          "relative grid place-items-center rounded-full bg-gradient-to-br from-white to-surface-2 transition-all duration-300",
          core,
          m.ring,
          m.glow,
          state === "speaking" && "animate-breathe"
        )}
        style={reactive ? { transform: `scale(${1 + level * 0.16})` } : undefined}
      >
        {state === "speaking" ? (
          <Equalizer compact={sm} />
        ) : reactive ? (
          <ReactiveBars level={level} compact={sm} />
        ) : state === "thinking" || state === "connecting" ? (
          <Loader2 className={cn(icon, "animate-spin text-amber")} />
        ) : muted ? (
          <MicOff className={cn(icon, "text-faint")} />
        ) : (
          <Mic
            className={cn(
              icon,
              state === "listening" ? "text-emerald" : "text-ink/60"
            )}
          />
        )}
      </div>

      {!hideLabel && (
        <p
          className={cn(
            "font-medium text-muted",
            sm ? "mt-3 text-[12px]" : "mt-6 text-[15px]"
          )}
        >
          {t(m.labelKey)}
        </p>
      )}
    </div>
  );
}

/** Synthetic equalizer for when the tutor is speaking. */
function Equalizer({ compact = false }: { compact?: boolean }) {
  const h = compact ? 18 : 34;
  return (
    <div className={cn("flex items-end", compact ? "gap-1" : "gap-1.5")}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={cn(
            "origin-bottom rounded-full bg-brand",
            compact ? "w-1" : "w-1.5"
          )}
          style={{
            height: h,
            animation: `bar-eq 0.9s ease-in-out ${i * 0.12}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

/** Real mic-driven bars while the student is talking. */
function ReactiveBars({ level, compact = false }: { level: number; compact?: boolean }) {
  const weights = [0.55, 0.85, 1, 0.8, 0.5];
  const base = compact ? 6 : 10;
  const span = compact ? 24 : 46;
  return (
    <div className={cn("flex items-end", compact ? "gap-1" : "gap-1.5")}>
      {weights.map((w, i) => (
        <span
          key={i}
          className={cn(
            "rounded-full bg-emerald transition-[height] duration-75",
            compact ? "w-1" : "w-1.5"
          )}
          style={{ height: base + level * span * w }}
        />
      ))}
    </div>
  );
}
