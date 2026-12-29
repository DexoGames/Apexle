import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * On a phone the keyboard covers half the screen, and the browser scrolls the
 * puzzle away to keep the text box in view. While somebody is guessing, the page
 * folds up (`data-guessing` on the root, see App.module.css) so that the telemetry,
 * the map, the box and its list all fit in what is left.
 */
export function useKeyboardRoom(input: RefObject<HTMLInputElement>) {
  const stop = useRef<(() => void) | null>(null);

  const leave = useCallback(() => {
    stop.current?.();
    stop.current = null;
  }, []);

  const enter = useCallback(() => {
    if (stop.current || !matchMedia("(max-width: 820px) and (pointer: coarse)").matches) return;
    const root = document.documentElement;
    const view = window.visualViewport;
    const full = view?.height ?? innerHeight;
    let covered = false;

    const fit = () => {
      const height = view?.height ?? innerHeight;
      // put away without leaving the box, as Android's back button does
      if (covered && height > full - 80) return input.current?.blur();
      covered ||= height < full - 120;
      root.style.setProperty("--seen", `${Math.round(height)}px`);
      // the browser may already have scrolled to where the box used to be
      if (scrollY || view?.offsetTop) scrollTo({ top: 0, behavior: "instant" });
    };

    root.dataset.guessing = "";
    // it takes a moment to slide up, so until then go by about how much it covers
    root.style.setProperty("--seen", `${Math.round(full * 0.56)}px`);
    scrollTo({ top: 0, behavior: "instant" });
    view?.addEventListener("resize", fit);
    stop.current = () => {
      view?.removeEventListener("resize", fit);
      delete root.dataset.guessing;
      root.style.removeProperty("--seen");
    };
  }, [input]);

  useEffect(() => leave, [leave]);
  return { enter, leave };
}
