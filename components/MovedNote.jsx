"use client";

import { X } from "lucide-react";

export function MovedNote({ moved, onDismiss }) {
  if (!moved) return null;
  const number = (id) => id.replace("sem", "");
  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 px-3 py-2 text-sm"
    >
      <span>
        Semester {number(moved.from)} is over, showing semester{" "}
        {number(moved.to)}.
      </span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss">
        <X className="h-4 w-4 text-muted-foreground" />
      </button>
    </div>
  );
}
