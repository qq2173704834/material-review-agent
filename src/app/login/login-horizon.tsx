import type { ReactElement } from "react";

export function LoginHorizon(): ReactElement {
  return (
    <div className="login-horizon" aria-hidden="true">
      <div className="login-sky">
        <svg viewBox="0 0 1440 540" preserveAspectRatio="none">
          <defs>
            <linearGradient id="dusk-cloud" x2="0" y2="1">
              <stop stopColor="#fff6d8" />
              <stop offset=".4" stopColor="#ffdfda" />
              <stop offset="1" stopColor="#ffc4cb" stopOpacity=".35" />
            </linearGradient>
            <linearGradient id="dusk-trail" x1="1" x2="0">
              <stop stopColor="white" stopOpacity="0" />
              <stop offset="1" stopColor="white" />
            </linearGradient>
            <path id="dusk-star" d="M0-8Q1-1 7 0Q1 1 0 8Q-1 1-7 0Q-1-1 0-8Z" />
          </defs>
          <g className="login-stars" fill="#fffaf1">
            <use href="#dusk-star" x="97" y="149" />
            <use href="#dusk-star" x="305" y="64" />
            <use href="#dusk-star" x="693" y="97" />
            <use href="#dusk-star" x="920" y="52" />
            <use href="#dusk-star" x="1165" y="154" />
            <use href="#dusk-star" x="1366" y="214" />
            <path d="M1150 11L986 109L994 100Z" fill="url(#dusk-trail)" opacity=".8" />
          </g>
          <g className="login-clouds" fill="url(#dusk-cloud)">
            <path
              d="M-60 267Q-9 178 50 234C91 206 133 228 147 267Q204 251 251 297H-60Z"
              opacity=".7"
            />
            <path
              className="login-cloud-near"
              d="M-60 348Q5 287 94 355C131 333 199 337 222 376Q259 367 290 383L356 393H-60Z"
            />
            <path d="M189 435Q233 416 267 420Q296 393 346 414Q365 408 399 425L452 435Z" />
            <path
              className="login-cloud-near"
              d="M584 364Q608 351 639 351C654 323 706 314 734 334Q769 285 828 308Q887 245 965 297Q1016 285 1070 345L1138 364Z"
              opacity=".8"
            />
            <path
              d="M1179 337Q1210 289 1285 322C1316 271 1340 264 1379 273Q1402 216 1494 226V346Z"
              opacity=".85"
            />
            <path
              className="login-cloud-near"
              d="M1110 425Q1192 371 1258 407Q1307 360 1369 395C1382 375 1433 336 1494 375V431Z"
            />
          </g>
          <path
            d="M0 428L77 463L133 455L251 502L313 490L408 535L454 540H0ZM530 540L588 518L622 519L721 475L770 490L945 419L1146 498L1252 440L1301 455L1398 389L1440 402V540Z"
            fill="#b092cc"
          />
          <path
            d="M0 462L65 486L113 480L219 516L265 520L334 540H0ZM637 540L765 502L811 509L920 455L1111 513L1208 482L1259 492L1340 457L1440 447V540Z"
            fill="#887cc2"
          />
          <path
            d="M0 492Q71 499 117 523L217 540H0ZM1190 540L1229 531L1254 534L1344 495L1374 497L1440 470V540Z"
            fill="#615ca3"
          />
        </svg>
      </div>
      <div className="login-sea">
        <svg viewBox="0 0 1440 360" preserveAspectRatio="none">
          <g stroke="#d4ffff" strokeWidth="2" strokeLinecap="round" opacity=".75">
            <path d="M6 12h104m41 0h48M45 38h23m25 0h46M592 14h30m11 0h45M1090 67h122m18 0h34M1302 22h77m8 0h21M1272 49h47" />
          </g>
          <path
            className="study-wave"
            d="M-80 78Q21 29 203 72T558 66T952 81T1500 58V380H-80Z"
            fill="#3688cd"
            opacity=".28"
          />
          <path
            className="study-wave study-wave-middle"
            d="M-80 114C170 72 315 183 566 124S873 92 1071 131S1327 100 1500 129V380H-80Z"
            fill="#4476da"
            opacity=".35"
          />
          <g className="study-wave study-wave-front">
            <path
              d="M-80 162C146 104 283 239 522 178S929 185 1115 191S1335 135 1500 152V380H-80Z"
              fill="#4c51c3"
              opacity=".28"
            />
            <path
              d="M-80 162C146 104 283 239 522 178S929 185 1115 191S1335 135 1500 152"
              fill="none"
              stroke="#c7f9ff"
              strokeWidth="3"
              opacity=".55"
            />
          </g>
          <path
            className="study-wave study-wave-middle"
            d="M-80 240C187 293 339 198 594 235S890 313 1154 256S1320 239 1500 257V380H-80Z"
            fill="#5342ad"
            opacity=".35"
          />
          <g
            className="study-wave"
            fill="none"
            stroke="#cfffff"
            strokeWidth="3"
            strokeLinecap="round"
            opacity=".5"
          >
            <path d="M44 92q25-4 66-2M414 198q45-2 69-9M644 123q38-9 91-7M1294 96q38-5 65-2m10 1h16M184 292q57-9 116-20M700 232q88 14 133 15M1272 195l94-14M1100 310q59-8 98-18" />
          </g>
        </svg>
      </div>
    </div>
  );
}
