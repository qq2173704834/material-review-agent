import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type RefObject,
} from "react";
import styles from "./seascape.module.css";

type SceneProps = {
  bottle: RefObject<HTMLButtonElement | null>;
  onAdd: (opener: HTMLButtonElement) => void;
  disabled: boolean;
  /** 仅保存成功后递增的令牌；驱动瓶口 620ms 上浮气泡。 */
  celebration?: number | null;
};

// Interleave depths so reducing density still leaves all three layers.
const BUBBLES = [
  [12, 7, 17, 61],
  [21, 15, 12, 29],
  [32, 23, 10, 42],
  [4, 11, 14, 82],
  [74, 6, 18, 36],
  [41, 9, 16, 77],
  [84, 29, 9, 55],
  [78, 12, 13, 9],
  [96, 9, 16, 86],
  [10, 32, 8, 18],
  [26, 9, 16, 95],
  [92, 19, 11, 31],
  [64, 13, 12, 12],
  [33, 6, 17, 62],
  [17, 17, 11, 52],
  [60, 6, 18, 44],
  [90, 15, 13, 73],
  [38, 20, 10, 17],
  [69, 24, 9, 79],
  [53, 8, 16, 91],
] as const;

export function Seascape({ bottle, onAdd, disabled, celebration = 0 }: SceneProps): ReactElement {
  const scene = useRef<HTMLDivElement>(null);
  const inViewRef = useRef(false);
  const [burst, setBurst] = useState(false);

  useEffect(() => {
    const element = scene.current;
    if (!element) return;
    const device = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    const isLite =
      (device.hardwareConcurrency ?? 8) <= 4 ||
      (device.deviceMemory ?? 8) <= 4 ||
      device.connection?.saveData;
    if (isLite) element.dataset.lite = "true";
    let inView = false;
    const sync = (): void => {
      const running = inView && !document.hidden;
      inViewRef.current = running;
      element.dataset.running = String(running);
      if (!running) setBurst(false);
    };
    const observer = new IntersectionObserver((entries) => {
      inView = entries.some((entry) => entry.isIntersecting);
      sync();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useEffect(() => {
    if (!celebration) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!inViewRef.current || document.hidden) return;
    setBurst(true);
    const timer = window.setTimeout(() => setBurst(false), 620);
    return () => window.clearTimeout(timer);
  }, [celebration]);

  return (
    <div className={styles.scene} ref={scene}>
      <div aria-hidden="true" className={styles.beams} />
      <Reef />
      <div className={styles.water} aria-hidden="true">
        {BUBBLES.map(([left, size, seconds, phase], index) => (
          <span
            key={left}
            className={styles.bubble}
            data-depth={size > 21 ? "near" : size > 10 ? "middle" : "far"}
            style={
              {
                left: left + "%",
                width: size,
                height: size,
                "--drift": (index % 2 ? -1 : 1) * (8 + size / 2) + "px",
                "--height": phase + "%",
                animationDuration: seconds + "s",
                animationDelay: -((seconds * phase) / 100) + "s",
              } as CSSProperties
            }
          />
        ))}
      </div>
      <button
        ref={bottle}
        type="button"
        className={styles.bottle}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label="点击漂流瓶，新增记忆"
        onClick={(event) => onAdd(event.currentTarget)}
      >
        <span className={styles.lift}>
          <span className={styles.bob}>
            <GlassBottle />
          </span>
        </span>
      </button>
      {burst && (
        <div
          className={styles.celebration}
          data-testid="memory-bottle-celebration"
          aria-hidden="true"
        >
          <i />
          <i />
          <i />
        </div>
      )}
    </div>
  );
}

function GlassBottle(): ReactElement {
  const id = useId();
  const fill = (name: string): string => `url(#${id}-${name})`;
  const body =
    "M55 40H101V58C101 65 126 67 128 93L130 154Q130 174 111 177Q78 182 45 177Q26 174 26 154L28 93C30 67 55 65 55 58Z";
  return (
    <svg className={styles.glass} viewBox="0 0 156 192" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id={id + "-glass"} x1="0" x2=".23" y2="1">
          <stop stopColor="#faffff" stopOpacity=".82" />
          <stop offset=".25" stopColor="#b1ffff" stopOpacity=".46" />
          <stop offset=".6" stopColor="#4ddfee" stopOpacity=".24" />
          <stop offset=".86" stopColor="#29e8d8" stopOpacity=".6" />
          <stop offset="1" stopColor="#96ffea" stopOpacity=".82" />
        </linearGradient>
        <linearGradient id={id + "-edge"}>
          <stop stopColor="#dfffff" stopOpacity=".76" />
          <stop offset=".15" stopColor="#d7ffff" stopOpacity=".16" />
          <stop offset=".56" stopColor="#026e9d" stopOpacity=".04" />
          <stop offset=".91" stopColor="#0b728e" stopOpacity=".38" />
          <stop offset="1" stopColor="#abfff8" stopOpacity=".87" />
        </linearGradient>
        <linearGradient id={id + "-cork"}>
          <stop stopColor="#f6a465" />
          <stop offset=".27" stopColor="#ffcc84" />
          <stop offset=".73" stopColor="#e59152" />
          <stop offset="1" stopColor="#b96140" />
        </linearGradient>
        <linearGradient id={id + "-paper"} x1=".3" x2=".7" y2="1">
          <stop stopColor="#ffdf99" />
          <stop offset=".22" stopColor="#fff8d7" />
          <stop offset=".8" stopColor="#ffeabb" />
          <stop offset="1" stopColor="#ffc77c" />
        </linearGradient>
      </defs>
      <path d={body} fill={fill("glass")} />
      <path d={body} fill={fill("edge")} stroke="#b8ffff" strokeWidth="2.6" />
      <path
        d="M30 151Q80 158 126 145V154Q125 169 112 171Q78 176 44 171Q29 169 30 151"
        fill="#82ffed"
        opacity=".39"
      />
      <path
        d="M34 156Q36 170 52 170Q96 174 112 168"
        stroke="#deffff"
        strokeWidth="3"
        strokeLinecap="round"
        opacity=".72"
      />
      <g transform="rotate(-10 80 119)">
        <path d="M52 98H106L108 151Q109 160 99 161H52Z" fill="#20608c" opacity=".24" />
        <path
          d="M47 93Q47 85 55 85H105Q98 88 99 97L104 148Q105 155 97 155H49L47 93"
          fill={fill("paper")}
          stroke="#fff0c7"
          strokeWidth="1.5"
        />
        <path d="M99 98Q97 85 105 85Q111 85 111 98Z" fill="#edb46e" />
        <path
          d="M59 104H86M59 114H91M59 124H78"
          stroke="#d78950"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M99 155Q92 155 92 143H42Q41 155 49 155Z"
          fill="#ffd78c"
          stroke="#fff2bb"
          strokeWidth="1.5"
        />
        <path d="M86 132C75 125 84 118 87 124C93 117 99 126 86 132" fill="#fa8667" />
      </g>
      <path d="M34 118L115 76Q124 82 124 96L33 143Z" fill="white" opacity=".095" />
      <path
        d="M36 137V100Q36 77 59 72M62 64V58M37 146V149"
        stroke="#f2ffff"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M120 110L121 149Q121 159 116 162"
        stroke="#acffff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M58 18Q78 14 98 18L95 49Q79 52 61 49Z" fill={fill("cork")} />
      <ellipse cx="78" cy="18" rx="20" ry="4" fill="#ffd599" />
      <path
        d="M66 26L68 25M81 31L84 32M92 24L93 25M71 35L71 34M77 24L78 24"
        stroke="#be673f"
        opacity=".7"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect
        x="49"
        y="37"
        width="58"
        height="13"
        rx="5"
        fill={fill("glass")}
        stroke="#cdffff"
        strokeWidth="2.5"
      />
      <path d="M51 41H86" stroke="white" strokeWidth="4" strokeLinecap="round" />
      <path d="M55 53Q76 58 102 53M55 57Q81 62 102 56" stroke="#915033" strokeWidth="3" />
      <path
        d="M55 53Q76 58 102 53M55 57Q81 62 102 56M94 56Q94 69 103 77"
        stroke="#ffda8e"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M105 70L108 76L115 77L110 82L111 89L105 86L99 89L100 82L95 77L102 76Z"
        fill="#ffb83f"
        stroke="#fff0b7"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M105 71L105 81L96 77L102 76Z" fill="#fff3ba" />
      <path
        d="M27 70Q29 59 37 58Q28 57 27 46Q25 57 17 58Q26 59 27 70M135 132Q136 125 142 124Q136 123 135 115Q134 123 128 124Q134 125 135 132"
        fill="#e7ffff"
      />
    </svg>
  );
}

function Reef(): ReactElement {
  return (
    <svg
      className={styles.reef}
      viewBox="0 0 700 210"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0 210Q130 183 236 194T436 182T575 166T700 127V210" fill="#18508b" opacity=".4" />
      <path d="M92 210Q241 169 341 198T560 186Q620 146 700 171V210" fill="#12316c" opacity=".41" />
      <g fill="#112f65" opacity=".55">
        <path d="M610 210Q600 162 568 160Q573 191 610 210M614 209Q584 140 619 115Q611 147 618 164Q622 174 614 209M616 210Q607 163 643 152Q642 178 616 210M650 210Q635 148 672 113Q654 153 661 185Q672 154 700 148V210" />
        <path d="M350 210Q354 181 331 168Q328 194 350 210M353 210Q345 174 371 154Q362 179 353 210M355 210Q362 185 382 183Q378 202 355 210" />
      </g>
      <g fill="#114079" opacity=".42">
        <path d="M151 115Q164 104 179 115L187 109L185 122L179 117Q165 127 151 115M199 92Q209 85 219 92L225 88V97L219 94Q209 100 199 92M188 138Q197 130 207 138L213 134V143L207 140Q197 146 188 138" />
      </g>
      <path
        d="M269 51Q271 43 278 42Q271 41 269 33Q268 41 261 42Q268 43 269 51M560 94Q562 88 567 88Q562 87 560 80Q559 87 553 88Q559 89 560 94"
        fill="#e6fffb"
        opacity=".9"
      />
    </svg>
  );
}
