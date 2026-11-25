// WB-102 (his pick 2026-11-25: CSS motion and one small hook, no library):
// scroll reveals. The hook says whether its element has come into view;
// the element's own CSS draws the slide-in, inside MOTION (classic.ts), so
// a device set to reduce motion shows it at once and still. With no
// IntersectionObserver (old browsers, jsdom) it counts as seen at once.
import { useEffect, useRef, useState } from 'react';

export function useReveal<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    // 15% in view is enough; each element shows once, then stops watching.
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setSeen(true);
        watch.disconnect();
      },
      { threshold: 0.15 },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return { ref, seen };
}
