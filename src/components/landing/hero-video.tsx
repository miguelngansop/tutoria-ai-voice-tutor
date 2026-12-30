"use client";

/**
 * The hero's background loop: a printed page being read.
 *
 * It is decorative, so it sits behind everything (`-z-10`, `aria-hidden`) and
 * must never cost the headline its legibility — two masks do that work:
 *   • a horizontal fade that quiets the left half, where the headline sits;
 *   • a vertical fade so the loop dissolves into the page instead of ending on
 *     a hard edge.
 *
 * Motion is a preference, not a given. `prefers-reduced-motion` keeps the poster
 * frame and never starts playback, so the composition survives either way.
 */
export function HeroVideo() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      style={{
        // Same mask both ways: WebKit still wants the prefixed property.
        maskImage:
          "linear-gradient(to right, rgba(0,0,0,.32) 0%, rgba(0,0,0,.62) 40%, #000 72%), linear-gradient(to bottom, transparent, #000 14%, #000 80%, transparent)",
        WebkitMaskImage:
          "linear-gradient(to right, rgba(0,0,0,.32) 0%, rgba(0,0,0,.62) 40%, #000 72%), linear-gradient(to bottom, transparent, #000 14%, #000 80%, transparent)",
        maskComposite: "intersect",
        WebkitMaskComposite: "source-in",
      }}
    >
      <video
        className="h-full w-full object-cover motion-reduce:hidden"
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        poster="/hero/hero.jpg"
      >
        {/* WebM first: 280 KB against 387 KB, and every browser that plays it
            prefers it. The MP4 is the Safari-and-older fallback. */}
        <source src="/hero/hero.webm" type="video/webm" />
        <source src="/hero/hero.mp4" type="video/mp4" />
      </video>
      {/* Reduced motion: the still frame, so the section keeps its texture. */}
      <div
        className="hidden h-full w-full bg-cover bg-center motion-reduce:block"
        style={{ backgroundImage: "url(/hero/hero.jpg)" }}
      />
    </div>
  );
}
