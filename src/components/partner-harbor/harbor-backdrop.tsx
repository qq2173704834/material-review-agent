"use client";

import type { ReactElement } from "react";
import seaBackground from "./harbor-sea.webp";
import styles from "./partner-harbor.module.css";

// The local-reflection sea plate from outputs/Visual-final/reflected-sea.webp
// (2400x1400 = 12:7, same generator family as the v3 ocean) keeps the water
// colour, whale/island/dock/bottle reflections and contact tone. It carries no
// foreground object or fixed interaction ring; every object above it is live
// Three.js.

export function HarborBackdrop(): ReactElement {
  return (
    // Local static WebP is loaded directly so the sea plate stays pixel-exact
    // without the image optimiser rescaling it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={seaBackground.src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={styles.backdrop}
    />
  );
}
