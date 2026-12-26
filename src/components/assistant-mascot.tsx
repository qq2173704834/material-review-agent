"use client";
import {
  useEffect,
  useId,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactElement,
} from "react";

/** Original project artwork, shared by the launcher and conversation header. */
type Mood = "idle" | "thinking" | "reading" | "planning" | "complete" | "adjusted" | "error";
const faces: Record<Mood, ReactElement> = {
  idle: (
    <g>
      <ellipse
        className="mascot-eye mascot-eye-left"
        cx="28"
        cy="39"
        rx="3"
        ry="4"
        fill="#154964"
      />
      <ellipse
        className="mascot-eye mascot-eye-right"
        cx="49"
        cy="39"
        rx="3"
        ry="4"
        fill="#154964"
      />
      <path
        d="M34 46Q39 51 44 46"
        fill="none"
        stroke="#17546e"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </g>
  ),
  thinking: (
    <g>
      <ellipse cx="30" cy="36" rx="2.6" ry="3.4" fill="#154964" />
      <ellipse cx="51" cy="36" rx="2.6" ry="3.4" fill="#154964" />
      <circle cx="39" cy="48" r="2.4" fill="none" stroke="#17546e" strokeWidth="2" />
      <circle cx="64" cy="12" r="2.6" fill="#6D4FD8" />
      <circle cx="71" cy="12" r="2.6" fill="#8B74E4" />
      <circle cx="78" cy="12" r="2.6" fill="#A795EC" />
    </g>
  ),
  reading: (
    <g>
      <ellipse cx="28" cy="39" rx="3" ry="4" fill="#154964" />
      <ellipse cx="49" cy="39" rx="3" ry="4" fill="#154964" />
      <path
        d="M62 16q8-5 16 0v12q-8-5-16 0zm0 0q-8-5-16 0v12q8-5 16 0"
        fill="#fff"
        stroke="#6D4FD8"
        strokeWidth="2"
      />
      <path d="M62 16v12" stroke="#6D4FD8" strokeWidth="2" />
    </g>
  ),
  planning: (
    <g>
      <ellipse cx="28" cy="39" rx="3" ry="4" fill="#154964" />
      <ellipse cx="49" cy="39" rx="3" ry="4" fill="#154964" />
      <path d="M58 20l8-7 9 5-2 10-10 3z" fill="#fff" stroke="#6D4FD8" strokeWidth="2" />
      <path d="M59 23l6 3 8-7" fill="none" stroke="#2F9E91" strokeWidth="2" />
      <circle cx="58" cy="20" r="2.5" fill="#FF9A3C" />
      <circle cx="73" cy="18" r="2.5" fill="#FF9A3C" />
      <circle cx="63" cy="31" r="2.5" fill="#FF9A3C" />
    </g>
  ),
  complete: (
    <g>
      <path
        d="M24 40Q28 35 32 40M45 40Q49 35 53 40"
        fill="none"
        stroke="#154964"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path d="M32 46Q39 55 46 46Z" fill="#17546e" />
      <path d="M70 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#FF9A3C" />
      <path d="M8 18l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z" fill="#FF9A3C" />
    </g>
  ),
  adjusted: (
    <g>
      <ellipse cx="28" cy="39" rx="3" ry="4" fill="#154964" />
      <path
        d="M45 39Q49 36 53 39"
        fill="none"
        stroke="#154964"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M33 46Q39 52 45 46"
        fill="none"
        stroke="#17546e"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="70" cy="16" r="9" fill="#6D4FD8" />
      <path
        d="M66 16l3 3 5-6"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  ),
  error: (
    <g>
      <path d="M24 33l7 3M54 33l-7 3" stroke="#154964" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="28" cy="40" rx="3" ry="3.6" fill="#154964" />
      <ellipse cx="49" cy="40" rx="3" ry="3.6" fill="#154964" />
      <path
        d="M33 49Q36 46 39 49Q42 52 45 49"
        fill="none"
        stroke="#17546e"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M64 22Q68 28 64 31Q60 28 64 22Z" fill="#7FC8F8" stroke="#2F6FDE" strokeWidth="1.2" />
    </g>
  ),
};
export function AssistantMascot({
  thinking = false,
  mood = "idle",
  interactive = false,
  size = 48,
  panel = false,
}: {
  thinking?: boolean;
  mood?: Mood;
  interactive?: boolean;
  size?: number;
  panel?: boolean;
}): ReactElement {
  const state = thinking ? "thinking" : mood;
  const coatId = useId();
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [passwordActive, setPasswordActive] = useState(false);
  useEffect(() => {
    if (!interactive) return;
    let timeout: number | undefined;
    function respondToPasswordInput(): void {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      setPasswordActive(true);
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => setPasswordActive(false), 520);
    }
    window.addEventListener("study-password-input", respondToPasswordInput);
    return () => {
      window.removeEventListener("study-password-input", respondToPasswordInput);
      window.clearTimeout(timeout);
    };
  }, [interactive]);
  function followPointer(event: PointerEvent<SVGSVGElement>): void {
    if (!interactive || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setGaze({
      x: Math.max(-1.3, Math.min(1.3, ((event.clientX - bounds.left) / bounds.width - 0.5) * 2.6)),
      y: Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - 0.5) * 2)),
    });
  }
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 84 80"
      data-mood={state}
      className={`assistant-mascot shrink-0 ${state === "thinking" ? "is-thinking" : ""} ${interactive ? "is-interactive" : ""} ${passwordActive ? "is-password-active" : ""}`}
      onPointerMove={interactive ? followPointer : undefined}
      onPointerLeave={interactive ? () => setGaze({ x: 0, y: 0 }) : undefined}
      style={
        interactive
          ? ({ "--gaze-x": `${gaze.x}px`, "--gaze-y": `${gaze.y}px` } as CSSProperties)
          : undefined
      }
    >
      {interactive ? (
        <defs>
          <radialGradient id={coatId} cx=".28" cy=".15" r=".88">
            <stop stopColor="#bbfff4" />
            <stop offset=".49" stopColor="#55d7df" />
            <stop offset="1" stopColor="#438acb" />
          </radialGradient>
        </defs>
      ) : (
        <ellipse cx="39" cy="73" rx="24" ry="3" fill="#0f766e" opacity=".12" />
      )}
      <g className="mascot-body">
        <path
          className="mascot-tail"
          d="M60 51Q69 37 76 40Q79 48 70 52Q79 59 73 65Q64 65 60 58"
          fill="#38b4c2"
          stroke="#17546e"
          strokeWidth="2"
        />
        <path
          d="M12 43C12 23 27 16 40 19C55 19 65 32 65 47C66 63 53 69 36 67C19 66 9 58 12 43Z"
          fill={interactive ? `url(#${coatId})` : "#64c9d9"}
          stroke="#17546e"
          strokeWidth="2"
        />
        {interactive && (
          <path
            d="M17 38Q18 32 23 29"
            fill="none"
            stroke="#fff"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity=".72"
          />
        )}
        <path d="M17 48Q37 58 61 48Q61 64 38 64Q20 63 17 48" fill="#e5fbff" />
        <path
          d="M20 25L23 16L29 18L33 12L39 16L46 12L50 19L57 18L59 28Q39 20 20 25Z"
          fill="#fff"
          stroke="#17546e"
          strokeWidth="1.7"
        />
        <path d="M28 23Q40 19 51 24" fill="none" stroke="#17546e" strokeWidth="3" />
        <circle cx="22" cy="46" r="4" fill="#f9a8bf" opacity=".65" />
        <circle cx="55" cy="46" r="4" fill="#f9a8bf" opacity=".65" />
        <g className="mascot-eyes">{faces[state]}</g>
        {interactive && (
          <>
            <path className="mascot-closed-eye mascot-closed-eye-left" d="M25 40Q28 37 31 40" />
            <path className="mascot-closed-eye mascot-closed-eye-right" d="M46 40Q49 37 52 40" />
          </>
        )}
        <path
          d="M20 52Q13 48 10 54Q13 60 23 58"
          fill="#38b4c2"
          stroke="#17546e"
          strokeWidth="1.6"
        />
        <path d="M35 57L28 53L29 63L36 60L43 64L46 54L38 57" fill="#17546e" />
        <circle cx="37" cy="58" r="2.6" fill="#f5faff" />
      </g>
      {panel && (
        <g className="mascot-panel-fx" aria-hidden="true">
          <g className="mascot-bubbles">
            <circle className="mascot-bubble" cx="66" cy="22" r="2" fill="#6d4fd8" />
            <circle className="mascot-bubble" cx="72" cy="19" r="2" fill="#8b74e4" />
            <circle className="mascot-bubble" cx="78" cy="22" r="2" fill="#a795ec" />
          </g>
          <g className="mascot-book">
            <path
              d="M62 16q8-5 16 0v12q-8-5-16 0zm0 0q-8-5-16 0v12q8-5 16 0"
              fill="#fff"
              stroke="#6d4fd8"
              strokeWidth="1.6"
            />
            <path d="M62 16v12" stroke="#6d4fd8" strokeWidth="1.6" />
          </g>
          <g className="mascot-map">
            <path
              d="M60 16l8-4 9 4 8-4v14l-8 4-9-4-8 4z"
              fill="#eef9ff"
              stroke="#6d4fd8"
              strokeWidth="1.6"
            />
            <path d="M64 20l4 2 9-4M68 22v8" fill="none" stroke="#2ea98b" strokeWidth="1.4" />
          </g>
          <g className="mascot-route">
            <path
              d="M58 26q10-12 24-6"
              fill="none"
              stroke="#6d4fd8"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <circle cx="82" cy="20" r="2.4" fill="#6d4fd8" />
          </g>
          <g className="mascot-sparkle">
            <path d="M70 10l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ff9a3c" />
            <path
              d="M8 16l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z"
              fill="#ff9a3c"
            />
          </g>
        </g>
      )}
    </svg>
  );
}
