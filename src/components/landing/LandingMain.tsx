"use client";

import { useEffect, useRef, type ReactNode } from "react";

export default function LandingMain({ children }: { children: ReactNode }) {
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = main.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const targets = root.querySelectorAll<HTMLElement>("section:not(:first-child), #features li");
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.setAttribute("data-entered", "");
      }
    });

    function observe() {
      observer.disconnect();
      for (const target of targets) {
        // Keep the initial viewport and deep-linked sections immediately readable.
        target.removeAttribute("data-entered");
        if (!motion.matches && target.getBoundingClientRect().top >= window.innerHeight) {
          observer.observe(target);
        }
      }
    }
    observe();
    motion.addEventListener("change", observe);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", observe);
    };
  }, []);

  return <main ref={main} id="main">{children}</main>;
}
