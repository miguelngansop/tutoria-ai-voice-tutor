"use client";

// The controlled Figboard renderer. Give it a lesson; it lays the ops out in
// COLUMNS (fill top→bottom, then the next column to the right — the natural
// flow), reveals them one-by-one (useReveal), and glides a 2-axis
// "camera" to whatever is being written. The board is an infinite canvas: pan it
// freely, zoom (⌘/Ctrl-wheel & pinch), and a "back to live" pill jumps back to the
// writing. Pure consumer of DrawLessonResult (the SAME payload the tldraw board
// receives); never touches tldraw.
//
// Pan = transform: translate on the world (unbounded, no scrollbar, smooth).
// Zoom = CSS `zoom` on the columns wrapper (reflows → text stays crisp; transform
// scale would blur it). Both compose as screen = pan + localPos·zoom, so zoom-
// around-cursor is exact. Camera follow tweens pan (rAF; native smooth-scroll is a
// silent no-op under reduced-motion).

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ArrowDownToLine } from "lucide-react";
import { useTranslations } from "next-intl";
import type { DrawLessonResult } from "@/lib/whiteboard";
import { buildFigPlan, planColumns, type FigItem } from "./figboard-layout";
import { FigBlock } from "./figboard-blocks";
import { DrawnElbow, type Pt } from "./figboard-annotations";
import { HandMarker, measureSegments, blockPolygon, readDur } from "./figboard-hand";
import { useReveal } from "./use-reveal";
import { useVoiceSync } from "./use-voice-sync";

interface ArrowGeo {
  from: Pt;
  to: Pt;
  label?: string;
}

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.6;
const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));

// prefers-reduced-motion as an external store (no setState-in-effect).
const RM_QUERY = "(prefers-reduced-motion: reduce)";
const subscribeRM = (cb: () => void) => {
  if (typeof window === "undefined") return () => {};
  const m = window.matchMedia(RM_QUERY);
  m.addEventListener?.("change", cb);
  return () => m.removeEventListener?.("change", cb);
};
const getRM = () => (typeof window !== "undefined" ? window.matchMedia(RM_QUERY).matches : false);

export function FigboardCanvas({
  lesson,
  playing = true,
  speaking,
  externalCount,
  narrationText,
  handWriting = false,
}: {
  lesson: DrawLessonResult | null;
  playing?: boolean;
  /** When provided, the write-on paces with the tutor's speech (Phase 3). */
  speaking?: boolean;
  /** The agent's playout-synced reveal cues — each advance is sent the moment
   *  that part's sentence starts playing, so this is the SOURCE OF TRUTH and
   *  takes precedence over everything. null → no agent stream. */
  externalCount?: number | null;
  /** The tutor's spoken transcript for THIS lesson so far (grows as it talks).
   *  FALLBACK pacer via word-anchoring when no agent cues are available. */
  narrationText?: string | null;
  /** Show a marker hand that traces each line as it's written.
   *  The hand drives the reveal line-by-line; the text itself never moves. */
  handWriting?: boolean;
}) {
  const t = useTranslations("tutor");
  const reduceMotion = useSyncExternalStore(subscribeRM, getRM, () => false);
  const handOn = handWriting && !reduceMotion;
  const plan = useMemo(() => (lesson ? buildFigPlan(lesson) : null), [lesson]);
  const items = useMemo(() => plan?.items ?? [], [plan]);
  // Read live speech state at scheduling time without restarting the timeline.
  const speakingRef = useRef(speaking ?? true);
  useEffect(() => {
    speakingRef.current = speaking ?? true;
  }, [speaking]);
  const localCount = useReveal(items, playing, speaking === undefined ? undefined : speakingRef);
  // Voice-synced count: the transcript-anchored FALLBACK pacer.
  const voiceCount = useVoiceSync(items, {
    narrationText,
    speaking: speaking ?? false,
    enabled: narrationText != null,
  });
  // Source of truth, in order: the agent's playout-synced cues (each "advance" is
  // sent at the instant that part's sentence starts playing — exact by
  // construction) → transcript-anchored voice sync → the local timer.
  const count =
    externalCount != null
      ? Math.min(Math.max(0, externalCount), items.length)
      : voiceCount != null
        ? voiceCount
        : localCount;

  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const refMap = useRef<Map<string, HTMLElement>>(new Map());
  const [arrows, setArrows] = useState<ArrowGeo[]>([]);

  // Marker-hand state: the element, the in-flight rAF, and the last count we saw
  // (so we only "write" on a single-step advance, not on a batch reveal).
  const handRef = useRef<HTMLDivElement>(null);
  const handAnimRef = useRef<number | null>(null);
  const prevCountRef = useRef(0);

  // Column layout: how tall a column gets before flowing into the next one. A
  // real board fills its full height (top-left → down → next column), so budget
  // the whole viewport minus the top bar / breathing room. planColumns then
  // assigns each item a column.
  const [maxColH, setMaxColH] = useState(640);
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const measure = () => setMaxColH(Math.max(360, vp.clientHeight - 150));
    measure();
    // Mid-lesson resize: re-budget the columns (the follow effect then re-aims).
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    return () => ro.disconnect();
  }, []);
  const colOf = useMemo(() => planColumns(items, maxColH).colOf, [items, maxColH]);
  // Group the REVEALED items by their (fixed) column, preserving order.
  const colGroups = useMemo(() => {
    const groups: { item: FigItem; i: number }[][] = [];
    for (let i = 0; i < count; i++) {
      const c = colOf[i] ?? 0;
      (groups[c] ||= []).push({ item: items[i], i });
    }
    for (let c = 0; c < groups.length; c++) groups[c] ||= [];
    return groups;
  }, [items, count, colOf]);

  // Camera state: pan (translate, screen px) + zoom, all in refs (handlers
  // read/write them every frame; there's no visible zoom readout to re-render for).
  const panX = useRef(0);
  const panY = useRef(0);
  const scaleRef = useRef(1);
  const tweenRef = useRef<number | null>(null);
  const userControlled = useRef(false); // user took over → stop auto-follow
  const [following, setFollowing] = useState(true);

  const applyTransform = useCallback(() => {
    const w = worldRef.current;
    if (w) w.style.transform = `translate(${panX.current}px, ${panY.current}px)`;
  }, []);

  const cancelTween = useCallback(() => {
    if (tweenRef.current != null) cancelAnimationFrame(tweenRef.current);
    tweenRef.current = null;
  }, []);

  // Real-whiteboard camera: the writing is
  // ALWAYS full size — 34px, zoom 1, never shrunk to fit. It starts top-left;
  // when the writing flows into a column past the right edge, the camera walks
  // HORIZONTALLY along the board just enough to show that column, like a
  // teacher stepping sideways. No vertical movement, ever.
  const BOARD_PAD = 56; // world inset
  const COL_W = 480; // .figboard-column width
  const COL_GAP = 72; // .figboard-columns gap

  // Horizontal glide (rAF tween) — the only camera movement that exists.
  const tweenPanX = useCallback(
    (tx: number, ms = 620) => {
      cancelTween();
      const sx = panX.current;
      const dx = tx - sx;
      if (Math.abs(dx) < 1) return;
      // Hidden tab → rAF is suspended entirely; land instantly so the board is
      // correctly positioned the moment the student comes back.
      if (typeof document !== "undefined" && document.hidden) {
        panX.current = tx;
        applyTransform();
        return;
      }
      const t0 = performance.now();
      const ease = (p: number) => 1 - Math.pow(1 - p, 3);
      const frame = (now: number) => {
        const p = Math.min(1, (now - t0) / ms);
        panX.current = sx + dx * ease(p);
        applyTransform();
        if (p < 1) tweenRef.current = requestAnimationFrame(frame);
        else tweenRef.current = null;
      };
      tweenRef.current = requestAnimationFrame(frame);
    },
    [cancelTween, applyTransform]
  );

  // Slide so the ACTIVE column's right edge is inside the viewport; columns
  // fully visible already → stay put (left edge never goes past BOARD_PAD).
  const followActiveColumn = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const c = colOf[Math.max(0, count - 1)] ?? 0;
    const z = scaleRef.current;
    const colRight = (c * (COL_W + COL_GAP) + COL_W) * z;
    const target = Math.min(BOARD_PAD, vp.clientWidth - BOARD_PAD - colRight);
    tweenPanX(target);
  }, [colOf, count, tweenPanX]);

  const resetView = useCallback(() => {
    const cols = columnsRef.current;
    if (!cols) return;
    scaleRef.current = 1;
    cols.style.zoom = "1";
    panX.current = BOARD_PAD;
    panY.current = BOARD_PAD;
    applyTransform();
  }, [applyTransform]);

  const takeControl = useCallback(() => {
    cancelTween();
    if (!userControlled.current) {
      userControlled.current = true;
      setFollowing(false);
    }
  }, [cancelTween]);

  // Zoom by `factor`, keeping the viewport point (cx, cy) fixed. screen = pan +
  // p*zoom ⇒ pan' = cursor - (cursor - pan) * (zoom'/zoom). Pure math, no reflow.
  const zoomAround = useCallback(
    (factor: number, cx: number, cy: number) => {
      const cols = columnsRef.current;
      if (!cols) return;
      const z0 = scaleRef.current;
      const z1 = clampZoom(z0 * factor);
      if (Math.abs(z1 - z0) < 0.0005) return;
      const f = z1 / z0;
      panX.current = cx - (cx - panX.current) * f;
      panY.current = cy - (cy - panY.current) * f;
      scaleRef.current = z1;
      cols.style.zoom = String(z1); // CSS zoom → crisp text
      applyTransform();
      takeControl();
    },
    [applyTransform, takeControl]
  );

  // After each reveal — next frame, once layout settled — resolve cross-item
  // arrows now on the board. (No camera work: the board is fixed, like a real
  // whiteboard; the writing comes to the viewer, not the other way round.)
  useLayoutEffect(() => {
    if (!plan?.arrows.length) return;
    const cols = columnsRef.current;
    if (!cols) return;
    // Microtask (not rAF — rAF is throttled in background tabs, which would skip
    // the arrows). Layout is already done in this layout effect.
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const box = cols.getBoundingClientRect();
      const z = scaleRef.current; // rects are screen px; the svg lives in the zoomed wrapper
      const revealed = new Set(
        items.slice(0, count).map((it) => it.ref).filter(Boolean) as string[]
      );
      const geo: ArrowGeo[] = [];
      for (const a of plan.arrows) {
        if (!revealed.has(a.fromRef) || !revealed.has(a.toRef)) continue;
        const fe = refMap.current.get(a.fromRef);
        const te = refMap.current.get(a.toRef);
        if (!fe || !te) continue;
        const fb = fe.getBoundingClientRect();
        const tb = te.getBoundingClientRect();
        geo.push({
          from: { x: (fb.right - box.left) / z, y: (fb.top + fb.height / 2 - box.top) / z },
          to: { x: (tb.right - box.left) / z, y: (tb.top + tb.height / 2 - box.top) / z },
          label: a.label,
        });
      }
      setArrows(geo);
    });
    return () => {
      cancelled = true;
    };
  }, [count, plan, items]);

  // Marker hand: when a single new item appears, trace its lines with the nib and
  // reveal it line-by-line (clip-path) in step. The hand lives in column space, so
  // it pans/zooms with the board. Big jumps (reopen a saved board, batch reveal)
  // skip the animation — the block just shows. Falls back gracefully if a block
  // has no text (diagram/sketch) or can't be measured.
  useLayoutEffect(() => {
    const prev = prevCountRef.current;
    prevCountRef.current = count;
    const hand = handRef.current;
    const cols = columnsRef.current;
    if (handAnimRef.current != null) {
      cancelAnimationFrame(handAnimRef.current);
      handAnimRef.current = null;
    }
    if (!handOn || !hand || !cols) {
      hand?.classList.remove("is-active");
      return;
    }
    const singleStep = count - prev === 1 && count > 0 && playing;
    if (!singleStep) {
      hand.classList.remove("is-active");
      return;
    }
    const blocks = cols.querySelectorAll<HTMLElement>(".fig-item");
    const active = blocks[count - 1];
    if (!active) {
      hand.classList.remove("is-active");
      return;
    }
    const z = scaleRef.current || 1;
    const colsRect = cols.getBoundingClientRect();
    const dur = readDur(active);
    const park = (x: number, y: number) => {
      hand.style.transform = `translate(${x}px, ${y}px)`;
    };

    // No text to write (e.g. a diagram/sketch with no caption): rest the nib at
    // the block's centre while its figure pops/draws via CSS.
    const writeEl = active.querySelector<HTMLElement>(".fig-write");
    if (!writeEl) {
      const r = active.getBoundingClientRect();
      park((r.left + r.width / 2 - colsRect.left) / z, (r.top + r.height / 2 - colsRect.top) / z);
      hand.classList.add("is-active");
      const id = window.setTimeout(() => hand.classList.remove("is-active"), dur + 150);
      return () => window.clearTimeout(id);
    }

    const segs = measureSegments(writeEl, cols, z);
    if (!segs.length) {
      hand.classList.remove("is-active");
      return;
    }
    // Hide the active block now (before paint), then reveal as the nib moves.
    writeEl.style.clipPath = blockPolygon(segs, 0, 0);
    const lengths = segs.map((s) => Math.max(10, s.x1 - s.x0));
    const totalLen = lengths.reduce((a, b) => a + b, 0);
    let start = -1;
    hand.classList.add("is-active");
    const frame = (now: number) => {
      if (start < 0) start = now;
      const p = Math.min(1, (now - start) / dur);
      let d = p * totalLen;
      let k = 0;
      while (k < segs.length - 1 && d > lengths[k]) {
        d -= lengths[k];
        k++;
      }
      const f = lengths[k] ? Math.min(1, d / lengths[k]) : 1;
      const s = segs[k];
      park(s.x0 + (s.x1 - s.x0) * f, s.baseline);
      writeEl.style.clipPath = blockPolygon(segs, k, f);
      if (p < 1) {
        handAnimRef.current = requestAnimationFrame(frame);
      } else {
        handAnimRef.current = null;
        writeEl.style.clipPath = "none";
        hand.classList.remove("is-active");
      }
    };
    handAnimRef.current = requestAnimationFrame(frame);
    return () => {
      if (handAnimRef.current != null) {
        cancelAnimationFrame(handAnimRef.current);
        handAnimRef.current = null;
      }
      writeEl.style.clipPath = "none";
    };
  }, [count, handOn, playing]);

  // Top-left start at full size, then walk along to whichever column is being
  // written — unless the user has taken manual control of the view.
  useLayoutEffect(() => {
    if (!userControlled.current) resetView();
  }, [resetView]);
  useLayoutEffect(() => {
    if (!userControlled.current) followActiveColumn();
  }, [followActiveColumn]);

  // Manual navigation. Pointer-based so it covers mouse, trackpad AND touch:
  //   • 1 pointer (mouse drag / 1 finger) → pan, unbounded
  //   • 2+ pointers (touch pinch)         → zoom around the centroid + pan with it
  //   • wheel                             → pan; ⌘/Ctrl-wheel & trackpad pinch → zoom
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // we own wheel: never page-scroll or page-zoom
      if (e.ctrlKey || e.metaKey) {
        const r = vp.getBoundingClientRect();
        zoomAround(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
      } else {
        takeControl();
        panX.current -= e.deltaX;
        panY.current -= e.deltaY;
        applyTransform();
      }
    };

    const pointers = new Map<number, { x: number; y: number }>();
    let base: { cx: number; cy: number; dist: number } | null = null;
    let moved = false;

    const snapshot = () => {
      const pts = [...pointers.values()];
      const n = pts.length || 1;
      const cx = pts.reduce((s, p) => s + p.x, 0) / n;
      const cy = pts.reduce((s, p) => s + p.y, 0) / n;
      const dist = pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
      return { cx, cy, dist };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      base = snapshot();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const cur = snapshot();
      if (!base) {
        base = cur;
        return;
      }
      const dx = cur.cx - base.cx;
      const dy = cur.cy - base.cy;
      const twoPlus = pointers.size >= 2;
      if (!moved && (twoPlus || Math.hypot(dx, dy) > 4)) {
        moved = true;
        takeControl();
        vp.classList.add("is-grabbing");
      }
      if (moved) {
        panX.current += dx;
        panY.current += dy;
        applyTransform();
        if (twoPlus && base.dist > 0 && cur.dist > 0) {
          const r = vp.getBoundingClientRect();
          zoomAround(cur.dist / base.dist, cur.cx - r.left, cur.cy - r.top);
        }
      }
      base = cur;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      base = pointers.size ? snapshot() : null;
      if (pointers.size === 0) {
        moved = false;
        vp.classList.remove("is-grabbing");
      }
    };

    vp.addEventListener("wheel", onWheel, { passive: false });
    vp.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      vp.removeEventListener("wheel", onWheel);
      vp.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      cancelTween();
    };
  }, [applyTransform, cancelTween, takeControl, zoomAround]);

  const goLive = useCallback(() => {
    userControlled.current = false;
    setFollowing(true);
    resetView(); // full size, top-left…
    followActiveColumn(); // …then slide to wherever the writing is
  }, [resetView, followActiveColumn]);

  // Keyboard shortcuts: arrows pan, +/- zoom, 0 resets. Ignored while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const vp = viewportRef.current;
      if (!vp) return;
      const step = 90;
      const cx = vp.clientWidth / 2;
      const cy = vp.clientHeight / 2;
      switch (e.key) {
        case "ArrowLeft":
          takeControl();
          panX.current += step;
          applyTransform();
          break;
        case "ArrowRight":
          takeControl();
          panX.current -= step;
          applyTransform();
          break;
        case "ArrowUp":
          takeControl();
          panY.current += step;
          applyTransform();
          break;
        case "ArrowDown":
          takeControl();
          panY.current -= step;
          applyTransform();
          break;
        case "+":
        case "=":
          zoomAround(1.2, cx, cy);
          break;
        case "-":
        case "_":
          zoomAround(1 / 1.2, cx, cy);
          break;
        case "0":
          zoomAround(1 / scaleRef.current, cx, cy);
          goLive();
          return;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [applyTransform, takeControl, zoomAround, goLive]);


  return (
    <>
      <div className="figboard-viewport" ref={viewportRef}>
        <div className="figboard-world" ref={worldRef}>
          <div
            className="figboard-columns"
            ref={columnsRef}
            data-hand={handOn ? "on" : undefined}
            style={{ position: "relative" }}
          >
            {arrows.length > 0 && (
              <svg
                style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
              >
                {arrows.map((a, i) => (
                  <DrawnElbow key={i} from={a.from} to={a.to} play label={a.label} />
                ))}
              </svg>
            )}
            {colGroups.map((group, ci) => (
              <div className="figboard-column" key={ci}>
                {group.map(({ item, i }) => (
                  <div
                    key={i}
                    style={{ width: "100%" }}
                    ref={(el) => {
                      if (item.ref && el) refMap.current.set(item.ref, el);
                    }}
                  >
                    <FigBlock item={item} revealed />
                  </div>
                ))}
              </div>
            ))}
            {handOn && <HandMarker ref={handRef} />}
          </div>
        </div>
      </div>

      {/* No visible zoom control — the board auto-fits / walks;
          wheel, ⌘/Ctrl-wheel and pinch still zoom for power users. */}

      {!following && (
        <button className="figboard-live" onClick={goLive} title={t("figboardGoLive")}>
          <ArrowDownToLine className="h-3.5 w-3.5" />
          {t("figboardGoLive")}
        </button>
      )}
    </>
  );
}
