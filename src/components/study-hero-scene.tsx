"use client";

import type { ReactElement } from "react";
import { AssistantMascot } from "./assistant-mascot";

function SunsetSky({ panoramic }: { panoramic: boolean }): ReactElement {
  return (
    <>
      <defs>
        <linearGradient id="study-sky" x2="0" y2="1">
          <stop stopColor="#9084ef" />
          <stop offset=".37" stopColor="#c3afff" />
          <stop offset=".72" stopColor="#ffbbbf" />
          <stop offset="1" stopColor="#ffe89e" />
        </linearGradient>
        <radialGradient id="study-afterglow">
          <stop stopColor="#fff89a" />
          <stop offset=".46" stopColor="#ffce83" stopOpacity=".75" />
          <stop offset="1" stopColor="#ffae8f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="study-cloud" x2="0" y2="1">
          <stop stopColor="#fff9e5" />
          <stop offset="1" stopColor="#ffe3eb" stopOpacity=".5" />
        </linearGradient>
      </defs>
      {!panoramic && <path fill="url(#study-sky)" d="M0 0H620V202H0Z" />}
      <g className="study-sun">
        <circle cx="321" cy="165" r="157" fill="url(#study-afterglow)" />
        <circle cx="321" cy="165" r="65" fill="#fff5b2" opacity=".26" />
        <circle cx="321" cy="165" r="52" fill="#fffbd2" />
      </g>
      {!panoramic && (
        <>
          <g className="study-clouds" fill="url(#study-cloud)">
            <path d="M-10 118Q14 78 54 93C68 51 124 47 143 96Q170 82 187 106Q215 102 232 119Z" />
            <path d="M386 128Q403 105 425 114C436 90 464 92 475 112Q493 103 507 109C529 54 582 69 589 104Q612 91 640 110V128Z" />
            <path d="M163 147Q184 132 204 137Q221 115 249 138Q275 132 291 147Z" />
          </g>
          <path
            d="M0 193V130L62 150Q80 145 104 165Q169 141 212 177L229 175L282 201H0ZM366 200L407 175L425 177L490 144L539 165L620 114V201Z"
            fill="#b693d6"
          />
          <path
            d="M0 144Q65 151 108 187Q145 177 184 193L245 201H0ZM366 202Q402 181 436 188L542 152L620 138V202Z"
            fill="#887dcc"
          />
        </>
      )}
      <g
        className="study-birds"
        fill="none"
        stroke="#5b4d99"
        strokeWidth="3.5"
        strokeLinecap="round"
      >
        <path d="M190 79Q202 77 209 87Q212 74 227 71" />
        <path d="M232 98Q240 95 246 101Q249 94 257 93" />
        <path d="M256 63Q264 61 269 68Q273 59 281 59" />
      </g>
    </>
  );
}

function Bay({ panoramic }: { panoramic: boolean }): ReactElement {
  return (
    <>
      <defs>
        <linearGradient id="study-sea" x2="0" y2="1">
          <stop stopColor="#9ce9ee" />
          <stop offset=".4" stopColor="#51cadf" />
          <stop offset="1" stopColor="#4882e3" />
        </linearGradient>
        <linearGradient id="study-reflection" x2="0" y2="1">
          <stop stopColor="#fff6ae" />
          <stop offset="1" stopColor="#ffccd0" stopOpacity="0" />
        </linearGradient>
      </defs>
      {!panoramic && <path d="M0 200H620V410H0Z" fill="url(#study-sea)" />}
      <path d="M279 200H363L402 307H236Z" fill="url(#study-reflection)" opacity=".75" />
      <g className="study-glints" stroke="#fffbd9" strokeLinecap="round" strokeWidth="4">
        <path d="M273 201H368M303 208H354M266 215H313M327 220H362M292 229H341M260 237H282M316 244H366M295 253H326M309 262H323" />
      </g>
      {!panoramic && (
        <>
          <path
            className="study-wave"
            d="M-40 251Q28 221 139 237T348 255T660 248V420H-40Z"
            fill="#28b4ce"
            opacity=".45"
          />
          <path
            className="study-wave study-wave-middle"
            d="M-40 272C94 329 146 246 285 284S489 306 660 265V420H-40Z"
            fill="#3997db"
            opacity=".52"
          />
          <path
            className="study-wave study-wave-front"
            d="M-40 309C75 258 227 378 418 321Q560 276 660 335V420H-40Z"
            fill="#5368d3"
            opacity=".48"
          />
          <g fill="none" stroke="#ceffff" strokeLinecap="round" strokeWidth="3">
            <path
              className="study-wave study-wave-front"
              d="M-40 309C75 258 227 378 418 321Q560 276 660 335"
              opacity=".62"
            />
            <path
              className="study-wave"
              d="M88 335q33 11 69 8m62 17q45 6 78 3m155-17q29-9 50-9M14 265h40m425 9h40m12-6h17"
              opacity=".64"
            />
          </g>
        </>
      )}
    </>
  );
}

function LighthouseIsland(): ReactElement {
  return (
    <>
      <defs>
        <linearGradient id="study-beam">
          <stop stopColor="#fffbd3" stopOpacity="0" />
          <stop offset="1" stopColor="#fffbd3" stopOpacity=".92" />
        </linearGradient>
        <path id="study-pine" d="M0 0L10-27H6L16-51L26-27H22L32 0Z" />
      </defs>
      <ellipse cx="477" cy="226" rx="121" ry="11" fill="#5778c6" opacity=".45" />
      <path d="M366 222L391 204L402 186Q463 144 534 177L594 224Z" fill="#434c9a" />
      <path
        d="M394 207L418 184L435 190L414 223H373ZM433 223L461 183L481 186L460 223ZM515 179L543 192L575 223H531Z"
        fill="#6c6bc5"
      />
      <use href="#study-pine" x="497" y="173" fill="#357990" />
      <use href="#study-pine" x="520" y="186" fill="#30597e" />
      <use href="#study-pine" x="376" y="208" fill="#30788a" />
      <path className="study-beam" d="M467 105L305 120V37L467 89Z" fill="url(#study-beam)" />
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d="M457 109H485L493 176H449Z" fill="#fff9e2" />
        <path d="M455 122H487L489 139H453Z" fill="#ff6566" />
        <path d="M475 109H485L493 176H478Z" fill="#72529d" opacity=".28" />
        <path d="M468 174V157Q471 150 476 157V174Z" fill="#413d84" />
        <path d="M471 77V60" stroke="#433e83" strokeWidth="4" />
        <path d="M471 60L494 65L471 72Z" fill="#ff6261" />
        <path d="M456 86H486V106H456Z" fill="#ffe483" stroke="#474181" strokeWidth="4" />
        <circle cx="471" cy="96" r="8" fill="#fffde3" />
        <path d="M450 86L471 71L492 86Z" fill="#ff7263" stroke="#524582" strokeWidth="3" />
        <path d="M451 108H491" stroke="#494384" strokeWidth="8" />
      </g>
      <path d="M411 166H448V187H411Z" fill="#fff9df" />
      <path d="M429 153L448 166V185H429Z" fill="#eac4c6" />
      <path d="M403 168L416 151H437L452 168H430L424 161L418 168Z" fill="#f97061" />
      <path d="M419 184V171H426V184M435 172H441V178H435Z" fill="#46478c" />
      <path
        d="M372 218Q417 155 491 168Q550 174 580 214Q523 186 469 192Q421 194 372 218"
        fill="#268b8d"
      />
      <path d="M379 211Q437 148 520 175Q453 175 422 199Z" fill="#89dcaa" />
      <path
        d="M386 219L398 205L422 209L433 224H373ZM481 224L497 208L514 213L521 224M539 224L555 200L572 201L596 224"
        fill="#3f4589"
      />
      <path
        d="M365 224H544M560 225H598M465 233H510"
        stroke="#dffff8"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  );
}

function SailingRoute(): ReactElement {
  return (
    <>
      <path
        className="study-route"
        d="M226 300C281 312 319 304 353 282S394 245 430 243"
        fill="none"
        stroke="white"
        strokeWidth="4"
        strokeDasharray="6 13"
        strokeLinecap="round"
      />
      <circle cx="430" cy="243" r="10" fill="#fff" />
      <circle cx="430" cy="243" r="6" fill="#ff796c" />
      <g className="study-paper-boat">
        <path d="M314 279L349 256L385 285Z" fill="#ffb675" />
        <path d="M349 256L355 285L320 284Z" fill="#fff1bd" />
        <path d="M305 269L374 284L365 293L327 291Z" fill="#fff" />
        <path d="M327 291L393 269L365 293Z" fill="#ffddd2" />
      </g>
      <ellipse cx="158" cy="299" rx="94" ry="13" fill="#304496" opacity=".3" />
      <path
        d="M61 292Q64 307 113 311M195 309Q230 307 247 296M96 319Q147 328 189 319"
        fill="none"
        stroke="#bbffff"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </>
  );
}

export function StudyHeroScene({ panoramic = false }: { panoramic?: boolean }): ReactElement {
  return (
    <div
      className="study-hero-scene"
      role={panoramic ? "group" : "img"}
      aria-label="夕阳下，小鲸鱼和纸船沿航线游向考试岛的灯塔"
    >
      <svg className="study-hero-landscape" viewBox="0 0 620 410" aria-hidden="true">
        <defs>
          <clipPath id="study-horizon">
            <rect width="620" height="200" />
          </clipPath>
          <clipPath id="study-cove">
            <path d="M22 237C28 126 119 98 219 48C300 7 448 4 530 77C604 143 625 247 568 313C523 367 427 353 354 378C259 408 185 368 115 351C58 337 17 294 22 237Z" />
          </clipPath>
          <path id="study-sparkle" d="M0-14Q2-2 12 0Q2 2 0 14Q-2 2-12 0Q-2-2 0-14Z" />
        </defs>
        <g clipPath={panoramic ? undefined : "url(#study-cove)"}>
          <g clipPath={panoramic ? "url(#study-horizon)" : undefined}>
            <SunsetSky panoramic={panoramic} />
          </g>
          <Bay panoramic={panoramic} />
          <LighthouseIsland />
          <SailingRoute />
        </g>
        <g fill="#fff" className="study-star">
          <use href="#study-sparkle" x="360" y="52" />
          <use href="#study-sparkle" x="261" y="231" />
          <use href="#study-sparkle" x="521" y="289" />
          <use href="#study-sparkle" x="309" y={panoramic ? 324 : 346} />
        </g>
        <use href="#study-sparkle" x="96" y="78" fill="#fdb854" />
        <use href="#study-sparkle" x="581" y="91" fill="#a69af8" />
      </svg>
      {panoramic ? (
        <button type="button" className="study-hero-whale" aria-label="让小鲸鱼跃出水面">
          <AssistantMascot interactive />
        </button>
      ) : (
        <div className="study-hero-whale">
          <AssistantMascot interactive />
        </div>
      )}
    </div>
  );
}
