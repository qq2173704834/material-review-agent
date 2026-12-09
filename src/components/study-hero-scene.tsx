"use client";
import type { ReactElement } from "react";
import { AssistantMascot } from "./assistant-mascot";

export function StudyHeroScene(): ReactElement {
  return (
    <div className="study-hero-scene" role="img" aria-label="小鲸鱼沿着海面上的备考航线前往考试岛">
      <svg className="study-hero-landscape" viewBox="0 0 620 410" aria-hidden="true">
        <defs>
          <linearGradient id="study-sky" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".96" />
            <stop offset="1" stopColor="#eee9ff" stopOpacity=".68" />
          </linearGradient>
          <linearGradient id="study-sea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#a4e5e8" />
            <stop offset="1" stopColor="#6fc8d1" />
          </linearGradient>
        </defs>
        <ellipse cx="317" cy="204" rx="286" ry="184" fill="url(#study-sky)" />
        <circle cx="492" cy="93" r="31" fill="#ffcc86" opacity=".8" />
        <path d="M45 235Q136 207 221 236T397 233T588 229V350H45Z" fill="url(#study-sea)" />
        <path
          d="M45 265Q133 237 221 264T397 261T588 257"
          fill="none"
          stroke="#fff"
          strokeWidth="5"
          opacity=".72"
        />
        <path
          d="M45 300Q136 273 226 300T407 297T588 292"
          fill="none"
          stroke="#d6f5f2"
          strokeWidth="4"
          opacity=".88"
        />
        <path
          d="M84 226C154 161 250 171 304 214S414 265 500 170"
          fill="none"
          stroke="#6d4fd8"
          strokeWidth="4"
          strokeDasharray="9 10"
          strokeLinecap="round"
        />
        <circle cx="84" cy="226" r="8" fill="#fff" stroke="#6d4fd8" strokeWidth="4" />
        <circle cx="304" cy="214" r="8" fill="#fff" stroke="#6d4fd8" strokeWidth="4" />
        <circle cx="500" cy="170" r="8" fill="#fff" stroke="#6d4fd8" strokeWidth="4" />
        <path d="M438 213Q464 173 501 184Q529 189 555 213Z" fill="#b5a4e9" />
        <path d="M455 205Q491 155 524 204Z" fill="#8bc69e" />
        <path
          d="M491 174V133H510V178M486 133H515L510 124H491Z"
          fill="#fff"
          stroke="#514385"
          strokeWidth="3"
        />
        <path d="M494 145H507M494 156H507" stroke="#ff9a3c" strokeWidth="5" />
        <path d="M480 124L500 111L520 124Z" fill="#ff9a3c" />
        <path d="M466 218H537" stroke="#514385" strokeWidth="4" strokeLinecap="round" />
        <path d="M118 126l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" fill="#fff" />
        <path d="M366 104l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#8b74e4" />
        <path
          d="M139 327Q193 312 251 328M324 333Q368 319 412 332"
          fill="none"
          stroke="#e7ffff"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <text x="476" y="244" fill="#514385" fontSize="15" fontWeight="700">
          考试岛
        </text>
      </svg>
      <div className="study-hero-whale">
        <AssistantMascot interactive />
      </div>
      <span className="study-hero-label study-hero-label-start">今天</span>
      <span className="study-hero-label study-hero-label-goal">一步步靠近目标</span>
    </div>
  );
}
