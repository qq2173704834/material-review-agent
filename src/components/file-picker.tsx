"use client";
import { useState, type ComponentProps, type ReactElement } from "react";
import { Upload } from "lucide-react";

export function FilePicker({
  onChange,
  ...props
}: Omit<ComponentProps<"input">, "type">): ReactElement {
  const [selection, setSelection] = useState("");
  return (
    <span className="file-picker">
      <Upload aria-hidden="true" size={17} />
      <span aria-hidden="true">
        {selection || (props.multiple ? "选择文件（可多选）" : "选择文件")}
      </span>
      <input
        {...props}
        type="file"
        onChange={(event) => {
          onChange?.(event);
          const files = Array.from(event.currentTarget.files ?? []);
          setSelection(files.length > 1 ? `已选择 ${files.length} 个文件` : files[0]?.name || "");
        }}
      />
    </span>
  );
}
