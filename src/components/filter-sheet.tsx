"use client";

import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import styles from "./exams/exam-center.module.css";

const CLOSE_ANIMATION_MS = 160;

export function FilterSheet({
  children,
  submitOnApply = false,
}: {
  children: ReactNode;
  submitOnApply?: boolean;
}): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef<number | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const id = useId();
  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );
  const requestClose = (): void => {
    if (isClosing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dialog.current?.close();
      return;
    }
    setIsClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setIsClosing(false);
      dialog.current?.close();
    }, CLOSE_ANIMATION_MS);
  };
  return (
    <>
      <button
        type="button"
        className={styles.filterAction}
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => dialog.current?.showModal()}
      >
        <SlidersHorizontal size={17} aria-hidden="true" />
        更多筛选
      </button>
      <dialog
        id={id}
        ref={dialog}
        className={`filter-sheet${isClosing ? " is-closing" : ""}`}
        aria-labelledby={id + "-title"}
        onCancel={(event) => {
          event.preventDefault();
          requestClose();
        }}
        onClick={(event) => {
          if (event.target === dialog.current) {
            const bounds = dialog.current.getBoundingClientRect();
            if (
              event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom
            )
              requestClose();
          }
        }}
      >
        <header>
          <h2 id={id + "-title"}>更多筛选</h2>
          <button type="button" aria-label="关闭筛选" onClick={requestClose}>
            <X size={20} />
          </button>
        </header>
        <div className={styles.sheetGrid}>{children}</div>
        <button
          type={submitOnApply ? "submit" : "button"}
          className={`${styles.filterSubmit} mt-4 w-full`}
          onClick={submitOnApply ? undefined : requestClose}
        >
          {submitOnApply ? "应用筛选" : "完成选择"}
        </button>
      </dialog>
    </>
  );
}
