import { CATEGORY_LABELS, EXAM_CATEGORIES } from "@/domain/exam-catalog";
import type { ReactElement } from "react";

type IconVariant =
  | "book-headphones"
  | "graduation-books"
  | "monitor-keyboard"
  | "blackboard"
  | "civic-building"
  | "calculator-coin"
  | "globe-bubble"
  | "trophy"
  | "book";

const CATEGORY_GROUPS: Record<string, string> = Object.fromEntries(
  EXAM_CATEGORIES.map(([id, , group]) => [id, group]),
);

function shade(hex: string, factor: number): string {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((offset) => {
    const base = Number.parseInt(value.slice(offset, offset + 2), 16);
    return Math.max(0, Math.min(255, Math.round(base * factor)))
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

function variantFor(category: string): IconVariant {
  const label = CATEGORY_LABELS[category] ?? category;
  if (category === "cet4" || category === "cet6") return "book-headphones";
  if (category === "teacher" || category === "teacher-recruit") return "blackboard";
  if (category === "accounting" || category === "cpa") return "calculator-coin";
  if (/竞赛/u.test(label)) return "trophy";
  const group = CATEGORY_GROUPS[category] ?? "";
  if (group === "升学" || group === "留学升学") return "graduation-books";
  if (group === "计算机" || group === "技术认证") return "monitor-keyboard";
  if (group === "就业招录") return "civic-building";
  if (group === "财经" || group === "国际财经") return "calculator-coin";
  if (group === "语言" || group === "留学语言" || group === "专业外语") return "globe-bubble";
  return "book";
}

function OpenBookHeadphones({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#32B6AD";
  const accent = "#FFCA78";
  return (
    <>
      <polygon points="8,30 31,24 31,47 8,52" fill={shade(base, 1.18)} />
      <polygon points="31,24 55,30 55,52 31,47" fill={shade(base, 1.06)} />
      <polygon points="8,52 31,47 31,51 8,56" fill={shade(base, 0.84)} />
      <polygon points="31,47 55,52 55,56 31,51" fill={shade(base, 0.72)} />
      <polygon points="12,30 29,26 29,43 12,47" fill="#F7F5FF" />
      <polygon points="33,26 51,30 51,47 33,43" fill="#FFFFFF" />
      <path
        d="M16 25 C16 11 48 11 48 25"
        fill="none"
        stroke={accent}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect x="13" y="23" width="6" height="11" rx="3" fill={shade(accent, 0.84)} />
      <rect x="45" y="23" width="6" height="11" rx="3" fill={shade(accent, 0.84)} />
      {showDetails && (
        <>
          <path
            d="M16 34 L26 32 M16 39 L26 37 M36 32 L47 34 M36 37 L47 39"
            stroke="#C9C0EA"
            strokeWidth="1.5"
          />
        </>
      )}
    </>
  );
}

function GraduationBooks({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#755AD7";
  const accent = "#FFC968";
  return (
    <>
      <polygon points="9,38 45,38 45,48 9,48" fill={base} />
      <polygon points="9,38 15,32 51,32 45,38" fill={shade(base, 1.18)} />
      <polygon points="45,38 51,32 51,42 45,48" fill={shade(base, 0.84)} />
      <polygon points="15,28 49,28 49,36 15,36" fill={shade(base, 1.06)} />
      <polygon points="15,28 21,22 55,22 49,28" fill={shade(base, 1.24)} />
      <polygon points="49,28 55,22 55,30 49,36" fill={shade(base, 0.84)} />
      <polygon points="36,10 54,17 36,24 18,17" fill={accent} />
      <polygon points="28,19 44,19 44,25 28,25" fill={shade(accent, 0.84)} />
      <path d="M54 17 L54 27" stroke={shade(accent, 0.72)} strokeWidth="2" strokeLinecap="round" />
      {showDetails && <circle cx="54" cy="28" r="2" fill={shade(accent, 0.72)} />}
    </>
  );
}

function MonitorKeyboard({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#5684DF";
  const accent = "#A5EBEC";
  return (
    <>
      <polygon points="11,13 49,8 49,36 11,41" fill={base} />
      <polygon points="11,13 49,8 54,11 16,16" fill={shade(base, 1.18)} />
      <polygon points="49,8 54,11 54,39 49,36" fill={shade(base, 0.84)} />
      <polygon points="15,16 46,12 46,33 15,37" fill={accent} />
      <polygon points="28,39 36,38 37,45 29,46" fill={shade(base, 0.84)} />
      <polygon points="9,46 47,42 56,46 18,50" fill={shade(base, 1.18)} />
      <polygon points="9,46 18,50 18,53 9,49" fill={shade(base, 0.84)} />
      <polygon points="18,50 56,46 56,49 18,53" fill={shade(base, 0.72)} />
      {showDetails && (
        <path
          d="M22 47 L44 45 M26 49 L48 47"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      )}
    </>
  );
}

function Blackboard({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#318F75";
  const accent = "#E5B17B";
  return (
    <>
      <polygon points="9,15 13,10 58,10 54,15" fill={shade(accent, 1.18)} />
      <polygon points="54,15 58,10 58,43 54,48" fill={shade(accent, 0.84)} />
      <rect x="9" y="15" width="45" height="33" rx="3" fill={accent} />
      <rect x="13" y="19" width="37" height="25" rx="2" fill={base} />
      {showDetails && (
        <>
          <path
            d="M18 27 L34 27 M18 33 L42 33"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect x="40" y="42" width="11" height="3" rx="1.5" fill="#FFFFFF" />
        </>
      )}
    </>
  );
}

function CivicBuilding({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#4167AC";
  const accent = "#F5E6C2";
  return (
    <>
      <polygon points="8,23 32,12 56,23 56,27 8,27" fill={shade(base, 1.18)} />
      <polygon points="32,12 56,23 56,27 32,16" fill={shade(base, 0.84)} />
      <rect x="11" y="27" width="8" height="19" fill={base} />
      <rect x="28" y="27" width="8" height="19" fill={base} />
      <rect x="45" y="27" width="8" height="19" fill={shade(base, 0.84)} />
      <polygon points="8,46 56,46 56,51 8,51" fill={shade(base, 1.06)} />
      <polygon points="39,36 54,33 54,49 39,52" fill={accent} />
      {showDetails && (
        <path d="M42 41 L51 39 M42 45 L51 43" stroke={shade(accent, 0.72)} strokeWidth="1.4" />
      )}
    </>
  );
}

function CalculatorCoin({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#E98A45";
  const accent = "#F7CA66";
  return (
    <>
      <polygon points="11,15 15,10 45,10 41,15" fill={shade(base, 1.18)} />
      <polygon points="41,15 45,10 45,48 41,52" fill={shade(base, 0.84)} />
      <rect x="11" y="15" width="30" height="37" rx="3" fill={base} />
      <rect x="15" y="19" width="22" height="9" rx="2" fill={accent} />
      {showDetails && (
        <g fill={shade(accent, 1.12)}>
          <rect x="15" y="32" width="5" height="4" rx="1" />
          <rect x="23" y="32" width="5" height="4" rx="1" />
          <rect x="31" y="32" width="5" height="4" rx="1" />
          <rect x="15" y="39" width="5" height="4" rx="1" />
          <rect x="23" y="39" width="5" height="4" rx="1" />
          <rect x="31" y="39" width="5" height="4" rx="1" />
          <rect x="23" y="46" width="13" height="4" rx="1" />
        </g>
      )}
      <ellipse cx="50" cy="49" rx="8" ry="4" fill={shade(accent, 0.84)} />
      <ellipse cx="50" cy="46" rx="8" ry="4" fill={accent} />
      {showDetails && <circle cx="50" cy="46" r="2" fill={shade(accent, 0.72)} />}
    </>
  );
}

function GlobeBubble({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#3BA9D0";
  const accent = "#70D4AE";
  return (
    <>
      <circle cx="28" cy="30" r="18" fill={base} />
      <path d="M10 30 H46 M28 12 V48" stroke={shade(base, 0.84)} strokeWidth="1.6" fill="none" />
      <ellipse
        cx="28"
        cy="30"
        rx="9"
        ry="18"
        stroke={shade(base, 0.84)}
        strokeWidth="1.6"
        fill="none"
      />
      <path
        d="M16 44 C22 50 34 50 40 44"
        stroke={shade(base, 0.72)}
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <rect x="41" y="36" width="15" height="11" rx="3" fill={accent} />
      <polygon points="43,46 48,46 43,51" fill={accent} />
      {showDetails && (
        <g fill="#FFFFFF">
          <circle cx="46" cy="41" r="1.3" />
          <circle cx="50" cy="41" r="1.3" />
          <circle cx="54" cy="41" r="1.3" />
        </g>
      )}
    </>
  );
}

function CompetitionTrophy({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#F6B848";
  const accent = "#7758CE";
  return (
    <>
      <path
        d="M20 16 H12 C12 27 16 31 22 31"
        stroke={shade(base, 0.84)}
        strokeWidth="3"
        fill="none"
      />
      <path
        d="M44 16 H52 C52 27 48 31 42 31"
        stroke={shade(base, 0.84)}
        strokeWidth="3"
        fill="none"
      />
      <polygon points="20,14 44,14 41,34 23,34" fill={base} />
      <polygon points="20,14 44,14 42,19 22,19" fill={shade(base, 1.18)} />
      <rect x="29" y="34" width="6" height="8" fill={shade(base, 0.84)} />
      <polygon points="22,42 42,42 42,49 22,49" fill={accent} />
      {showDetails && (
        <polygon
          points="32,22 33.6,26 38,26 34.4,28.6 35.6,32.5 32,30.2 28.4,32.5 29.6,28.6 26,26 30.4,26"
          fill={shade(accent, 1.18)}
        />
      )}
    </>
  );
}

function DefaultBook({ showDetails }: { showDetails: boolean }): ReactElement {
  const base = "#6D4FD8";
  return (
    <>
      <polygon points="11,18 16,13 52,13 47,18" fill={shade(base, 1.18)} />
      <polygon points="47,18 52,13 52,45 47,50" fill={shade(base, 0.84)} />
      <rect x="11" y="18" width="36" height="32" rx="3" fill={base} />
      <rect x="11" y="18" width="4" height="32" fill={shade(base, 0.72)} />
      {showDetails && (
        <>
          <rect x="21" y="26" width="19" height="3" rx="1.5" fill="#FFFFFF" opacity="0.8" />
          <rect x="21" y="33" width="13" height="3" rx="1.5" fill="#FFFFFF" opacity="0.6" />
        </>
      )}
    </>
  );
}

export function ExamCategoryIcon({
  category,
  size = 36,
}: {
  category: string;
  size?: number;
}): ReactElement {
  const showDetails = size >= 32;
  const variant = variantFor(category);
  let artwork: ReactElement;
  switch (variant) {
    case "book-headphones":
      artwork = <OpenBookHeadphones showDetails={showDetails} />;
      break;
    case "graduation-books":
      artwork = <GraduationBooks showDetails={showDetails} />;
      break;
    case "monitor-keyboard":
      artwork = <MonitorKeyboard showDetails={showDetails} />;
      break;
    case "blackboard":
      artwork = <Blackboard showDetails={showDetails} />;
      break;
    case "civic-building":
      artwork = <CivicBuilding showDetails={showDetails} />;
      break;
    case "calculator-coin":
      artwork = <CalculatorCoin showDetails={showDetails} />;
      break;
    case "globe-bubble":
      artwork = <GlobeBubble showDetails={showDetails} />;
      break;
    case "trophy":
      artwork = <CompetitionTrophy showDetails={showDetails} />;
      break;
    default:
      artwork = <DefaultBook showDetails={showDetails} />;
  }
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className="exam-category-icon"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="32" cy="56" rx="19" ry="3" fill="#332260" opacity="0.12" />
      {artwork}
    </svg>
  );
}
