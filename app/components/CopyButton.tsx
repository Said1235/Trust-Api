"use client";
import { useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  return (
    <button
      type="button"
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLabel("Copied");
        } catch {
          setLabel("Select and copy");
        }
        setTimeout(() => setLabel("Copy"), 1800);
      }}
    >
      {label}
    </button>
  );
}
