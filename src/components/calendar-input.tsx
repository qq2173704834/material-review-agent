"use client";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type ComponentProps, type ReactElement } from "react";
import { createPortal } from "react-dom";

type Props = ComponentProps<"input"> & { type: "date" | "month" };

export function CalendarInput({ type, ...props }: Props): ReactElement {
  const field = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [cursor, setCursor] = useState<Date>();
  const [selected, setSelected] = useState("");
  const isMonth = type === "month";

  function open(): void {
    const value = field.current?.value;
    setSelected(value || "");
    const date = value ? new Date(value + (isMonth ? "-01" : "") + "T12:00:00") : new Date();
    date.setDate(1);
    setCursor(date);
  }
  function selectValue(value: string): void {
    const input = field.current;
    if (!input) return;
    // Dispatch a native input event so controlled fields and ordinary HTML forms receive the same value.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    dialog.current?.close();
  }
  const year = cursor?.getFullYear() ?? 0,
    month = cursor?.getMonth() ?? 0;
  const prefix = String(year).padStart(4, "0") + "-" + String(month + 1).padStart(2, "0");
  function shift(step: number): void {
    setCursor(new Date(year + (isMonth ? step : 0), month + (isMonth ? 0 : step), 1, 12));
  }
  return (
    <span className="calendar-control">
      <input {...props} ref={field} type={type} />
      <button
        ref={opener}
        type="button"
        disabled={props.disabled || props.readOnly}
        aria-label={isMonth ? "选择月份" : "选择日期"}
        aria-haspopup="dialog"
        onClick={open}
      >
        <CalendarDays size={18} />
      </button>
      {cursor &&
        createPortal(
          <dialog
            ref={(node) => {
              dialog.current = node;
              if (node && !node.open) node.showModal();
            }}
            className="filter-sheet date-sheet"
            aria-label={isMonth ? "选择月份" : "选择日期"}
            onClose={() => {
              setCursor(undefined);
              opener.current?.focus();
            }}
          >
            <header>
              <button
                type="button"
                aria-label={isMonth ? "上一年" : "前一个月"}
                onClick={() => shift(-1)}
              >
                <ChevronLeft />
              </button>
              <strong>
                {year} 年 {isMonth ? "" : month + 1 + " 月"}
              </strong>
              <button
                type="button"
                aria-label={isMonth ? "下一年" : "后一个月"}
                onClick={() => shift(1)}
              >
                <ChevronRight />
              </button>
            </header>
            <div className={isMonth ? "month-grid" : "date-grid"}>
              {!isMonth && (
                <>
                  {["一", "二", "三", "四", "五", "六", "日"].map((day) => (
                    <small key={day}>{day}</small>
                  ))}
                  {Array.from({ length: (cursor.getDay() + 6) % 7 }, (_, i) => (
                    <span key={i} />
                  ))}
                </>
              )}
              {Array.from(
                { length: isMonth ? 12 : new Date(year, month + 1, 0).getDate() },
                (_, i) => {
                  const ordinal = String(i + 1).padStart(2, "0");
                  const value = isMonth
                    ? String(year).padStart(4, "0") + "-" + ordinal
                    : prefix + "-" + ordinal;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-label={value}
                      aria-pressed={selected === value}
                      disabled={Boolean(
                        (props.min && value < String(props.min)) ||
                        (props.max && value > String(props.max)),
                      )}
                      onClick={() => selectValue(value)}
                    >
                      {i + 1}
                      {isMonth ? " 月" : ""}
                    </button>
                  );
                },
              )}
            </div>
            <button
              type="button"
              className="button-secondary"
              onClick={() => dialog.current?.close()}
            >
              取消
            </button>
          </dialog>,
          document.body,
        )}
    </span>
  );
}
