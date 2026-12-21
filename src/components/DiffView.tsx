import { diffLines } from "diff";

/** Line diff with long unchanged stretches folded away. */
export default function DiffView({ oldText, newText }: { oldText: string; newText: string }) {
  const parts = diffLines(oldText, newText);
  const rows: { kind: "add" | "del" | "same" | "gap"; text: string }[] = [];

  for (const part of parts) {
    const lines = part.value.replace(/\n$/, "").split("\n");
    if (part.added) lines.forEach((text) => rows.push({ kind: "add", text }));
    else if (part.removed) lines.forEach((text) => rows.push({ kind: "del", text }));
    else if (lines.length > 6) {
      lines.slice(0, 2).forEach((text) => rows.push({ kind: "same", text }));
      rows.push({ kind: "gap", text: `… ${lines.length - 4} righe invariate …` });
      lines.slice(-2).forEach((text) => rows.push({ kind: "same", text }));
    } else lines.forEach((text) => rows.push({ kind: "same", text }));
  }

  const mark = { add: "+ ", del: "− ", same: "  ", gap: "" } as const;
  return (
    <pre className="diff" aria-label="Differenze">
      {rows.map((r, i) => (
        <div key={i} className={`diff-line diff-${r.kind}`}>
          {mark[r.kind]}
          {r.text}
        </div>
      ))}
    </pre>
  );
}
