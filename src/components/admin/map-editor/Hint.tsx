import type { ReactNode } from "react";

/** Explanation text that stays out of the way until asked for. */
export default function Hint({ title = "Come funziona", children }: { title?: string; children: ReactNode }) {
  return (
    <details className="me-help">
      <summary>ⓘ {title}</summary>
      <div className="me-help-body">{children}</div>
    </details>
  );
}
