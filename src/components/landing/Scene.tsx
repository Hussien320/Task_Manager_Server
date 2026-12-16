"use client";

import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import styles from "./landing.module.css";

const SceneCanvas = lazy(() => import("./SceneCanvas"));
export type SceneKind = "parcel" | "envelope";

let supported: boolean | undefined;
function hasWebGL() {
  if (supported !== undefined) return supported;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    supported = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    supported = false;
  }
  return supported;
}

class RenderBoundary extends Component<{ children: ReactNode; onFailure: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function Scene({ kind, children }: { kind: SceneKind; children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = stage.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let intersecting = false;
    function update() {
      const active = intersecting && !document.hidden && !reduced.matches;
      setVisible(active);
      if (reduced.matches) {
        setEnabled(false);
        setReady(false);
      } else if (active && hasWebGL()) {
        setEnabled(true);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      update();
    });
    observer.observe(node);
    reduced.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  const running = visible && !paused;
  const loaded = enabled && ready && !failed;
  return (
    <div ref={stage} className={styles.stage} data-ready={loaded} data-running={running}>
      <div aria-hidden="true" className={styles.still}>{children}</div>
      {enabled && !failed && (
        <div className={styles.render} aria-hidden="true">
          <RenderBoundary onFailure={() => setFailed(true)}>
            <Suspense fallback={null}>
              <SceneCanvas kind={kind} running={running} onReady={setReady} onFailure={setFailed} />
            </Suspense>
          </RenderBoundary>
        </div>
      )}
      {loaded && (
        <button type="button" className={styles.pause} onClick={() => setPaused(!paused)}
          aria-label={`${paused ? "Play" : "Pause"} ${kind} animation`}>
          {paused ? <Play size={16} /> : <Pause size={16} />}
        </button>
      )}
    </div>
  );
}
