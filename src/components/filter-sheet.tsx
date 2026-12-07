"use client";

import { useId, useRef, type ReactElement, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";

export function FilterSheet({ children }: { children: ReactNode }): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className="button-secondary"
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => dialog.current?.showModal()}
      >
        <SlidersHorizontal size={17} />
        更多筛选
      </button>
      <dialog
        id={id}
        ref={dialog}
        className="filter-sheet"
        aria-labelledby={id + "-title"}
        onClick={(event) => {
          if (event.target === dialog.current) {
            const bounds = dialog.current.getBoundingClientRect();
            if (
              event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom
            )
              dialog.current.close();
          }
        }}
      >
        <header>
          <h2 id={id + "-title"}>更多筛选</h2>
          <button type="button" aria-label="关闭筛选" onClick={() => dialog.current?.close()}>
            <X size={20} />
          </button>
        </header>
        <div className="filter-options">{children}</div>
        <button type="button" className="button-primary" onClick={() => dialog.current?.close()}>
          完成选择
        </button>
      </dialog>
    </>
  );
}
