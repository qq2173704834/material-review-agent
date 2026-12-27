import { useId, type ReactElement } from "react";

// An original vector harbour painted for the moments before WebGL is ready or when
// it cannot run at all. Composition mirrors the live 3D bay: sun and headlands, the
// terraced island with its orange-roofed book house, the wooden pier, the paper-hat
// whale in the left foreground and the drifting memory bottle on the right.

export interface HarborFallbackProps {
  partnerName: string;
}

interface PineProps {
  x: number;
  baseY: number;
  height: number;
}

function Pine({ x, baseY, height }: PineProps): ReactElement {
  const top = baseY - height;
  const mid1 = baseY - height * 0.44;
  const mid2 = baseY - height * 0.2;
  return (
    <g>
      <rect
        x={x - 4}
        y={baseY - height * 0.16}
        width={8}
        height={height * 0.18}
        rx={2}
        fill="#8a4f3a"
      />
      <polygon
        points={`${x},${top + height * 0.05} ${x - height * 0.3},${mid2} ${x + height * 0.3},${mid2}`}
        fill="#0f7486"
      />
      <polygon
        points={`${x + 1},${top + height * 0.2} ${x - height * 0.24},${mid1 + height * 0.06} ${x + height * 0.26},${mid1 + height * 0.06}`}
        fill="#169997"
      />
      <polygon
        points={`${x - 1},${top + height * 0.38} ${x - height * 0.19},${baseY - height * 0.06} ${x + height * 0.21},${baseY - height * 0.06}`}
        fill="#39c19d"
      />
      <polygon
        points={`${x},${top + height * 0.05} ${x},${mid1 + height * 0.04} ${x - height * 0.12},${mid2}`}
        fill="#3fa9c4"
        opacity={0.35}
      />
    </g>
  );
}

const BOOK_SPINES = ["#22b3a4", "#fff2d6", "#324678", "#f96349", "#ffc24d", "#7d63e0"];

export function HarborFallback({ partnerName }: HarborFallbackProps): ReactElement {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, "") || "harbor";
  const id = (name: string): string => `${uid}-${name}`;
  const url = (name: string): string => `url(#${id(name)})`;

  return (
    <svg
      className="harbor-fallback-art"
      data-testid="harbor-fallback-art"
      viewBox="0 0 718 419"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={`${partnerName}的学习港湾手绘插画：橙色屋顶的海边书屋、木码头、纸帽小鲸鱼和漂浮在海面的记忆瓶。`}
    >
      <defs>
        <linearGradient id={id("roof")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff8a5f" />
          <stop offset="0.55" stopColor="#f66a45" />
          <stop offset="1" stopColor="#e4523a" />
        </linearGradient>
        <linearGradient id={id("wall")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffaea" />
          <stop offset="1" stopColor="#ffe9c2" />
        </linearGradient>
        <linearGradient id={id("glass")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe69a" />
          <stop offset="1" stopColor="#ffc65e" />
        </linearGradient>
        <linearGradient id={id("whale")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5fe8fb" />
          <stop offset="0.55" stopColor="#2aa9e6" />
          <stop offset="1" stopColor="#1682d2" />
        </linearGradient>
        <linearGradient id={id("belly")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffdf4" />
          <stop offset="0.7" stopColor="#f2fbff" />
          <stop offset="1" stopColor="#c5f1ff" />
        </linearGradient>
        <linearGradient id={id("hat")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#cfe8ff" />
        </linearGradient>
        <linearGradient id={id("bottle")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0f93a6" />
          <stop offset="0.45" stopColor="#3fd2d0" />
          <stop offset="1" stopColor="#8ff5ea" />
        </linearGradient>
        <clipPath id={id("bodyClip")}>
          <ellipse cx="0" cy="0" rx="84" ry="62" />
        </clipPath>
        <clipPath id={id("roofClip")}>
          <polygon points="0,-178 -108,-96 -104,-82 0,-158" />
          <polygon points="0,-178 108,-96 104,-82 0,-158" />
        </clipPath>
        <clipPath id={id("gableClip")}>
          <polygon points="-80,-104 80,-104 0,-172" />
        </clipPath>
      </defs>

      {/* The sea and sky come from HarborBackdrop; this SVG only paints the
          foreground objects so a fallback never double-draws the background. */}

      {/* Far-off sailboat near the left headland. */}
      <g transform="translate(79 151) scale(0.8)">
        <ellipse cx="0" cy="12" rx="26" ry="6.5" fill="#a45c3e" />
        <ellipse cx="0" cy="10" rx="26" ry="5" fill="#d68b5c" />
        <rect x="-1.5" y="-34" width="3" height="44" rx="1.5" fill="#fff2d6" />
        <polygon points="0,-32 0,6 -19,6" fill="#ff9a57" />
        <polygon points="3,-24 3,6 21,6" fill="#fff4dc" />
        <ellipse
          cx="0"
          cy="18"
          rx="30"
          ry="3.5"
          fill="none"
          stroke="#d9fbff"
          strokeWidth="1.6"
          opacity="0.7"
        />
      </g>

      {/* Island group scaled and placed to the confirmed v3 composition. */}
      <g transform="translate(503 243) scale(0.66 0.78) translate(-456 -280)">
        {/* Island foam, then the terraced island itself. */}
        <ellipse
          cx="456"
          cy="283"
          rx="223"
          ry="56"
          fill="none"
          stroke="#efffff"
          strokeWidth="2.4"
          opacity="0.42"
        />
        <ellipse
          cx="456"
          cy="282"
          rx="211"
          ry="51"
          fill="none"
          stroke="#f2ffff"
          strokeWidth="3"
          opacity="0.82"
        />

        <g>
          <ellipse cx="456" cy="290" rx="201" ry="48.8" fill="#26999f" />
          <ellipse cx="456" cy="281.5" rx="201" ry="48.8" fill="#48ccc6" />
          <ellipse cx="456" cy="280" rx="190" ry="45.8" fill="#9a523f" />
          <ellipse cx="456" cy="271.5" rx="190" ry="46" fill="#d07e5a" />
          <ellipse cx="456" cy="269" rx="178.7" ry="42.8" fill="#d8974f" />
          <ellipse cx="456" cy="262" rx="178.7" ry="43.1" fill="#ffd198" />
          <ellipse cx="456" cy="259" rx="167.5" ry="39.9" fill="#37978a" />
          <ellipse cx="456" cy="252.5" rx="167.5" ry="40.3" fill="#7ad9af" />
          <ellipse cx="440" cy="243" rx="118" ry="24" fill="#a4ecc6" opacity="0.55" />
        </g>

        {/* Pines behind and beside the study. */}
        <Pine x={315} baseY={228} height={120} />
        <Pine x={341} baseY={217} height={146} />
        <Pine x={585} baseY={228} height={142} />
        <Pine x={614} baseY={244} height={111} />

        {/* Bushes and blossoms on the lawn. */}
        <g>
          <ellipse cx="222" cy="252" rx="15" ry="10" fill="#2f9d8a" />
          <ellipse cx="222" cy="249" rx="12" ry="8" fill="#77d7b0" opacity="0.8" />
          <circle cx="386" cy="266" r="4.4" fill="#fff4d2" />
          <circle cx="404" cy="270" r="4" fill="#ff9b95" />
          <circle cx="452" cy="274" r="4.4" fill="#ffd166" />
          <circle cx="502" cy="266" r="4" fill="#fff4d2" />
          <circle cx="528" cy="272" r="4.2" fill="#ff9b95" />
          <circle cx="558" cy="264" r="4" fill="#ffd166" />
          <circle cx="318" cy="258" r="4" fill="#ff9b95" />
          <circle cx="366" cy="258" r="4.4" fill="#ffd166" />
        </g>

        {/* Wooden pier leading from the water up to the study door. */}
        <g>
          <rect x="360" y="266" width="9" height="50" rx="4" fill="#9a583f" />
          <rect x="355" y="262" width="19" height="8" rx="4" fill="#fff2d0" />
          <rect x="452" y="266" width="9" height="50" rx="4" fill="#9a583f" />
          <rect x="447" y="262" width="19" height="8" rx="4" fill="#fff2d0" />
          {Array.from({ length: 11 }, (_, i) => (
            <g key={i}>
              <rect
                x="368"
                y={263 + i * 6.4}
                width="90"
                height="6"
                rx="2.6"
                fill={i % 2 ? "#e9a45f" : "#ffc487"}
              />
              <rect
                x="368"
                y={263 + i * 6.4}
                width="90"
                height="1.6"
                rx="0.8"
                fill="#ffdfb2"
                opacity="0.75"
              />
            </g>
          ))}
          <rect x="368" y="332" width="90" height="7" rx="3" fill="#b46b47" />
          <rect
            x="352"
            y="292"
            width="8"
            height="26"
            rx="4"
            fill="#fff2d0"
            transform="rotate(-14 356 305)"
          />
          <rect
            x="450"
            y="292"
            width="8"
            height="26"
            rx="4"
            fill="#fff2d0"
            transform="rotate(14 454 305)"
          />
        </g>

        {/* Orange-roofed seaside study with the open bookshelf facing the bay. */}
        <g transform="translate(466 234) rotate(-4) scale(0.86)">
          <rect x="-94" y="-18" width="188" height="18" rx="7" fill="#3f9f8d" opacity="0.35" />
          <rect x="-88" y="-12" width="176" height="12" rx="4" fill="#9a583f" />
          <rect x="-84" y="-106" width="168" height="98" rx="6" fill={url("wall")} />
          <polygon points="-80,-104 80,-104 0,-172" fill="#fff6e2" />
          <path d="M-80,-104 L0,-172 L80,-104" fill="none" stroke="#f4dfb8" strokeWidth="2" />
          {/* Roofline shadow, tiles and cream bargeboards. */}
          <polygon points="0,-178 -108,-96 -104,-82 0,-158" fill={url("roof")} />
          <polygon points="0,-178 108,-96 104,-82 0,-158" fill={url("roof")} />
          <g clipPath={url("roofClip")}>
            <polygon points="0,-178 -54,-137 -54,-30 0,-158" fill="#ffb08a" opacity="0.25" />
            {[8, 19, 30, 41, 52].map((d) => (
              <g key={d}>
                <line
                  x1={20}
                  y1={-158 + 0.731 * 20 - d - 14.6}
                  x2={124}
                  y2={-158 + 0.731 * 124 - d - 14.6}
                  stroke="#ffb48f"
                  strokeWidth="2.4"
                  opacity="0.62"
                />
                <line
                  x1={-124}
                  y1={-158 - 0.731 * -124 - d - 14.6}
                  x2={-20}
                  y2={-158 - 0.731 * -20 - d - 14.6}
                  stroke="#ffb48f"
                  strokeWidth="2.4"
                  opacity="0.62"
                />
              </g>
            ))}
            <line
              x1="0"
              y1="-180"
              x2="0"
              y2="-78"
              stroke="#ffd7bd"
              strokeWidth="4"
              opacity="0.55"
            />
          </g>
          <polygon
            points="0,-180 -110,-96 -110,-86 -0,-166"
            fill="none"
            stroke="#fff2d6"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <polygon
            points="0,-180 110,-96 110,-86 0,-166"
            fill="none"
            stroke="#fff2d6"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          {/* Chimney. */}
          <rect x="50" y="-174" width="22" height="58" rx="3" fill="#9a583f" />
          <rect x="46" y="-184" width="30" height="12" rx="4" fill="#f0a57c" />
          {/* Glowing round gable window. */}
          <circle cx="0" cy="-130" r="22" fill="#324678" />
          <circle cx="0" cy="-130" r="17.5" fill={url("glass")} />
          <circle cx="-5" cy="-136" r="6" fill="#fff7d2" opacity="0.7" />
          <rect x="-2" y="-150" width="4" height="40" rx="2" fill="#b06a48" />
          <rect x="-20" y="-132" width="40" height="4" rx="2" fill="#b06a48" />
          {/* Teal door with brass knob and book plaque. */}
          <rect x="-66" y="-84" width="44" height="77" rx="5" fill="#324678" />
          <rect x="-61" y="-79" width="34" height="72" rx="4" fill="#2fb3b4" />
          <rect x="-61" y="-79" width="34" height="10" rx="4" fill="#6fe0d8" opacity="0.7" />
          <rect x="-56" y="-56" width="24" height="3" rx="1.5" fill="#1c8a9a" />
          <rect x="-56" y="-26" width="24" height="3" rx="1.5" fill="#1c8a9a" />
          <circle cx="-34" cy="-44" r="3.4" fill="#ffc24d" />
          <circle cx="-35" cy="-45" r="1.2" fill="#fff3c2" />
          <rect x="-66" y="-100" width="46" height="12" rx="4" fill="#9a583f" />
          <polygon points="-50,-97 -43,-97 -43,-90" fill="#fff2d6" />
          <polygon points="-41,-97 -34,-97 -34,-90" fill="#fff9e8" />
          <rect x="-44" y="-97" width="2" height="8" fill="#ffb44b" />
          {/* Bookshelf: wooden frame, warm back board, three shelves of spines. */}
          <rect x="-2" y="-86" width="86" height="68" rx="4" fill="#9a583f" />
          <rect x="2" y="-82" width="76" height="62" rx="2" fill="#ffd88f" />
          {[0, 1, 2].map((shelf) => {
            const shelfBase = -24 - shelf * 21;
            return (
              <g key={shelf}>
                {Array.from({ length: 8 }, (_, j) => {
                  const height = 9 + ((j * 3 + shelf) % 5) * 2;
                  const color = BOOK_SPINES[(j + shelf) % BOOK_SPINES.length] ?? "#22b3a4";
                  return (
                    <g key={j}>
                      <rect
                        x={5 + j * 9.1}
                        y={shelfBase - height}
                        width={7.2}
                        height={height}
                        rx={1.4}
                        fill={color}
                      />
                      <rect
                        x={6.2}
                        y={shelfBase - height + 1.5}
                        width={4.8}
                        height={2}
                        rx={1}
                        fill="#fff8e6"
                        opacity="0.85"
                      />
                    </g>
                  );
                })}
                <rect x="1" y={shelfBase} width="78" height="4" rx="2" fill="#b06a48" />
              </g>
            );
          })}
          <rect x="-1" y="-51" width="84" height="4" rx="2" fill="#b06a48" />
          <rect x="-1" y="-72" width="84" height="4" rx="2" fill="#b06a48" />
          <rect x="-1" y="-30" width="84" height="4" rx="2" fill="#b06a48" />
        </g>
      </g>

      {/* Paper-hat whale floating in the left foreground. */}
      <g transform="translate(172 282) scale(1.02 0.96)">
        <ellipse
          cx="2"
          cy="36"
          rx="106"
          ry="22"
          fill="none"
          stroke="#dcfcff"
          strokeWidth="2.2"
          opacity="0.45"
        />
        <ellipse
          cx="2"
          cy="35"
          rx="92"
          ry="18"
          fill="none"
          stroke="#e4fdff"
          strokeWidth="3.4"
          opacity="0.85"
        />
        <ellipse
          cx="2"
          cy="34"
          rx="72"
          ry="13"
          fill="none"
          stroke="#d0fbff"
          strokeWidth="2"
          opacity="0.6"
        />
        {/* Tail flukes behind the body. */}
        <g transform="translate(-70 -6)">
          <path
            d="M8,10 C-18,2 -36,-12 -48,-30 C-34,-28 -22,-22 -12,-14 C-20,-28 -24,-40 -24,-52 C-12,-44 -2,-30 6,-14 Z"
            fill="#1794d4"
          />
          <path
            d="M4,-6 C-8,-14 -18,-26 -24,-44 C-16,-36 -8,-26 0,-16 Z"
            fill="#5fe4f8"
            opacity="0.75"
          />
        </g>
        {/* Plump body with a cream muzzle clipped to the silhouette. */}
        <ellipse cx="0" cy="0" rx="84" ry="62" fill={url("whale")} />
        <g clipPath={url("bodyClip")}>
          <ellipse cx="4" cy="34" rx="70" ry="38" fill={url("belly")} />
          <ellipse cx="10" cy="24" rx="52" ry="27" fill="#fffaf0" />
          <ellipse cx="-44" cy="-34" rx="42" ry="20" fill="#8df0ff" opacity="0.35" />
          <ellipse cx="6" cy="64" rx="86" ry="16" fill="#bfefff" opacity="0.45" />
        </g>
        {/* Flippers. */}
        <g transform="translate(-68 14) rotate(-24)">
          <ellipse cx="0" cy="0" rx="27" ry="12" fill="#1a86cc" />
          <ellipse cx="-3" cy="-3" rx="20" ry="6" fill="#57dcf5" opacity="0.6" />
        </g>
        <g transform="translate(70 12) rotate(24)">
          <ellipse cx="0" cy="0" rx="28" ry="12.5" fill="#1c8fd6" />
          <ellipse cx="0" cy="-3" rx="21" ry="6" fill="#63e1f7" opacity="0.65" />
        </g>
        {/* Eyes, cheeks and smile. */}
        <ellipse cx="-31" cy="-8" rx="8.6" ry="10.4" fill="#10294c" />
        <circle cx="-34" cy="-12" r="3" fill="#ffffff" />
        <circle cx="-28" cy="-4" r="1.7" fill="#a2ecff" />
        <ellipse cx="33" cy="-8" rx="8.6" ry="10.4" fill="#10294c" />
        <circle cx="30" cy="-12" r="3" fill="#ffffff" />
        <circle cx="36" cy="-4" r="1.7" fill="#a2ecff" />
        <ellipse
          cx="-55"
          cy="10"
          rx="10"
          ry="5"
          fill="#ff9e9e"
          opacity="0.72"
          transform="rotate(-14 -55 10)"
        />
        <ellipse
          cx="56"
          cy="10"
          rx="10"
          ry="5"
          fill="#ff9e9e"
          opacity="0.72"
          transform="rotate(14 56 10)"
        />
        <path
          d="M-15,19 C-8,31 10,31 19,17"
          fill="none"
          stroke="#153156"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <circle cx="-15" cy="19" r="2.8" fill="#153156" />
        <circle cx="19" cy="17" r="2.8" fill="#153156" />
        {/* Folded newspaper cap with a turned-up brim and an enamel star pin. */}
        <g transform="translate(8 -62) rotate(-7)">
          <path
            d="M-50,16 L50,16 L2,-44 Z"
            fill={url("hat")}
            stroke="#b9dffb"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M-50,16 L-8,16 L2,-44 Z" fill="#ffffff" opacity="0.9" />
          <path d="M50,16 L14,16 L2,-44 Z" fill="#c6e6ff" opacity="0.72" />
          <path d="M2,-44 L-8,16 L14,16 Z" fill="#e3f4ff" opacity="0.55" />
          <path
            d="M-52,12 L52,12 L44,-6 L-44,-6 Z"
            fill="#fdfbff"
            stroke="#b9dffb"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <rect x="-38" y="-3" width="76" height="3.4" rx="1.7" fill="#66bef4" opacity="0.85" />
          <path
            d="M20,-6 L23.4,1 L31,1.8 L25.4,7 L26.8,14.6 L20,11 L13.2,14.6 L14.6,7 L9,1.8 L16.6,1 Z"
            fill="#ff9c21"
            stroke="#ffe3a6"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </g>
        <circle cx="-92" cy="8" r="5" fill="#8ff3ff" opacity="0.85" />
        <circle cx="-80" cy="-4" r="3.2" fill="#b7f7ff" opacity="0.8" />
      </g>

      {/* Glass memory bottle drifting in the lower centre with ripples beneath it. */}
      <g transform="translate(366 327) scale(1.32)">
        <ellipse
          cx="0"
          cy="30"
          rx="38"
          ry="10"
          fill="none"
          stroke="#dcfcff"
          strokeWidth="2.6"
          opacity="0.85"
        />
        <ellipse
          cx="0"
          cy="31"
          rx="48"
          ry="13"
          fill="none"
          stroke="#dcfcff"
          strokeWidth="1.6"
          opacity="0.42"
        />
        <g transform="rotate(14) scale(1.16)">
          <rect x="-14" y="-38" width="28" height="10" rx="3" fill="#e9fffb" />
          <rect x="-10" y="-34" width="20" height="14" rx="4" fill="#a4f6ea" />
          <rect x="-9" y="-40" width="18" height="10" rx="3" fill="#b9794f" />
          <rect x="-12.5" y="-12" width="25" height="3" rx="1.5" fill="#ffd28a" />
          <rect x="-18" y="-28" width="36" height="48" rx="13" fill={url("bottle")} />
          <rect x="-13" y="-22" width="6" height="32" rx="3" fill="#e6fffb" opacity="0.78" />
          <circle cx="-10" cy="-15" r="2.4" fill="#ffffff" />
          <rect x="-13" y="-6" width="26" height="22" rx="3" fill="#fff2d0" />
          <circle cx="0" cy="0" r="4.4" fill="#ff8d7e" />
          <circle cx="0" cy="0" r="1.6" fill="#fff3e0" />
          <rect x="-8" y="7" width="16" height="2" rx="1" fill="#6fb3c2" />
          <rect x="-8" y="11" width="11" height="2" rx="1" fill="#6fb3c2" />
        </g>
      </g>
    </svg>
  );
}
