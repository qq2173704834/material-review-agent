"use client";

import { useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactElement, ReactNode } from "react";

const MAX_EFFECTS = 6;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

type SceneEffect = {
  id: number;
  kind: "starlight" | "ripple" | "splash";
  x: number;
  y: number;
};

function Starlight(): ReactElement {
  return (
    <svg viewBox="-60 -60 120 120" fill="#fff3ac">
      <path className="login-spark" d="M0-22Q3-3 18 0Q3 3 0 22Q-3 3-18 0Q-3-3 0-22Z" />
      <g className="login-flecks" fill="white">
        <path d="M28-40Q29-31 37-30Q29-29 28-20Q27-29 19-30Q27-31 28-40ZM-30 10Q-29 18-22 19Q-29 20-30 28Q-31 20-38 19Q-31 18-30 10Z" />
        <circle cx="-17" cy="-34" r="2.6" />
        <circle cx="37" cy="16" r="2.5" />
        <circle cx="9" cy="38" r="2" />
      </g>
    </svg>
  );
}

function Ripples(): ReactElement {
  return (
    <svg viewBox="-64 -48 128 96" fill="none">
      <g stroke="#e0ffff" strokeWidth="2.5">
        <ellipse className="login-ring" rx="61" ry="16" />
        <ellipse className="login-ring" rx="39" ry="10" />
      </g>
      <g className="login-drops" fill="white">
        <path d="M-17-10Q-34-15-35-29Q-22-25-17-10ZM13-13Q16-30 28-34Q28-22 13-13Z" />
        <circle cx="-6" cy="-34" r="3" />
        <circle cx="40" cy="-15" r="2.8" />
        <circle cx="-43" cy="-9" r="2.4" />
      </g>
    </svg>
  );
}

export function LoginScenery({ children }: { children: ReactNode }): ReactElement {
  const nextId = useRef(0);
  const [effects, setEffects] = useState<SceneEffect[]>([]);
  const jumping = effects.some((effect) => effect.kind === "splash");

  useEffect(() => {
    // Switching motion off cancels CSS animations without firing animationend.
    const motion = window.matchMedia(REDUCED_MOTION);
    const clearEffects = (): void => setEffects([]);
    motion.addEventListener("change", clearEffects);
    return () => motion.removeEventListener("change", clearEffects);
  }, []);

  function reactToClick(event: MouseEvent<HTMLDivElement>): void {
    if (window.matchMedia(REDUCED_MOTION).matches || !(event.target instanceof Element)) return;

    const stage = event.currentTarget;
    const whale = event.target.closest(".study-hero-whale");
    const sea = stage.querySelector(".login-sea");
    if (!sea || (whale && jumping)) return;

    const origin = stage.getBoundingClientRect();
    const onWater = event.clientY >= sea.getBoundingClientRect().top;
    const bounds = whale?.getBoundingClientRect();
    const effect: SceneEffect = {
      id: nextId.current++,
      kind: bounds ? "splash" : onWater ? "ripple" : "starlight",
      x: (bounds ? bounds.left + bounds.width / 2 : event.clientX) - origin.left,
      y: (bounds ? bounds.top + bounds.height * 0.86 : event.clientY) - origin.top,
    };
    setEffects((current) => [...current, effect].slice(-MAX_EFFECTS));
  }

  return (
    <div className={jumping ? "login-scenery is-jumping" : "login-scenery"} onClick={reactToClick}>
      {children}
      {effects.map(({ id, x, y, kind }) => (
        <span
          key={id}
          aria-hidden="true"
          className={`login-effect login-${kind}`}
          style={{ left: x, top: y }}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) {
              setEffects((current) => current.filter((item) => item.id !== id));
            }
          }}
        >
          {kind === "starlight" ? <Starlight /> : <Ripples />}
        </span>
      ))}
    </div>
  );
}
