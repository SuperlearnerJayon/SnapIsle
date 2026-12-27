// Only settle a scroll that began on the spread or crossed back into it.
// Reading the rest of the archive, zooming, and scrolling sheets stay native.
export function bookMotion(book: HTMLElement, story: HTMLElement, load: () => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const edge = () => Math.max(1, story.getBoundingClientRect().top + window.scrollY - 10);
  let drawFrame = 0, glideFrame = 0, timer = 0;
  let origin: number | undefined;
  let touching = false, lastY = scrollY;

  function draw() {
    drawFrame = 0;
    const t = Math.min(1, Math.max(0, scrollY / edge()));
    const blend = (v:number) => v * v * (3 - 2 * v);
    book.style.setProperty('--fade', String(blend(Math.min(1, t / .78))));
    story.style.setProperty('--reveal', String(blend(Math.min(1, t / .76))));
    if (story.getBoundingClientRect().top < innerHeight * 1.16) load();
  }
  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(glideFrame);
    origin = undefined;
  }
  const blocked = () => reduced.matches || document.querySelector('dialog[open]') ||
    (window.visualViewport?.scale ?? 1) > 1;
  function settle() {
    if (origin === undefined || touching) return;
    const start = origin;
    origin = undefined;
    const from = scrollY, end = edge();
    if (blocked() || from <= 1 || Math.abs(from - end) < 1) return;
    if (from > end && (start >= end - 20 || from > end + 68)) return;
    const distance = from - start;
    // A short, deliberate flick turns the page. Tiny nudges return to the nearest stop.
    const threshold = Math.min(54, end * .085);
    const forward = Math.abs(distance) < threshold ? from > end / 2 : distance > 0;
    const target = forward ? end : 0;
    const duration = 270 + 290 * Math.abs(target - from) / end;
    const begin = performance.now();
    function glide(now: number) {
      if (blocked()) return stop();
      const t = Math.min(1, Math.max(0, (now - begin) / duration));
      const ease = 1 - (1 - t) ** 3 * (1 + 2.5 * t);
      window.scrollTo({ top: from + (target - from) * ease, behavior: 'instant' });
      if (t < 1) glideFrame = requestAnimationFrame(glide);
    }
    glideFrame = requestAnimationFrame(glide);
  }
  function schedule() {
    if (origin === undefined || touching) return;
    clearTimeout(timer);
    timer = window.setTimeout(settle, 105);
  }
  function scroll() {
    lastY = scrollY;
    if (!drawFrame) drawFrame = requestAnimationFrame(draw);
    schedule();
  }
  function wheel(event: WheelEvent) {
    if (event.ctrlKey || blocked() || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    cancelAnimationFrame(glideFrame);
    // A compositor scroll may have already moved scrollY when this passive listener runs.
    origin ??= lastY;
    schedule();
  }
  function touch(event: TouchEvent) {
    stop();
    touching = true;
    if (event.touches.length === 1 && !blocked()) origin = scrollY;
  }
  function lift(event: TouchEvent) {
    touching = event.touches.length > 0;
    schedule();
  }
  // Mobile browser toolbars change the viewport height even during a normal swipe.
  let width = innerWidth;
  function resize() {
    if (width !== innerWidth) stop();
    width = innerWidth;
    scroll();
  }
  const listeners = new AbortController();
  const options = { passive: true, signal: listeners.signal };
  window.addEventListener('scroll', scroll, options);
  window.addEventListener('wheel', wheel, options);
  window.addEventListener('pointerdown', stop, options);
  window.addEventListener('touchstart', touch, options);
  window.addEventListener('touchend', lift, options);
  window.addEventListener('touchcancel', lift, options);
  window.addEventListener('keydown', stop, options);
  window.addEventListener('resize', resize, options);
  draw();
  return () => {
    listeners.abort();
    stop();
    cancelAnimationFrame(drawFrame);
  };
}
