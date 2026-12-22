const TOKEN = /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*"|'[^']*'|`[^`]*`)|\b(\d+)\b|\b(true|false|null|const|await|import|from|curl|POST|GET)\b/g;
const KINDS = ["tok-key", "tok-str", "tok-num", "tok-kw"];

function colour(line: string) {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    const kind = m.slice(1).findIndex((g) => g !== undefined);
    out.push(line.slice(at, m.index), <span key={m.index} className={KINDS[kind]}>{m[0]}</span>);
    at = m.index + m[0].length;
  }
  out.push(line.slice(at));
  return out;
}

/** Highlighted code. With reveal, lines arrive one after another. Kept out of browser translation. */
export function Code({ text, reveal = false, label }: { text: string; reveal?: boolean; label: string }) {
  return (
    <pre tabIndex={0} translate="no" aria-label={label} className={reveal ? "reveal" : undefined}>
      {text.split("\n").map((line, i) => (
        <span key={i} className="line" style={reveal ? { animationDelay: `${Math.min(i, 30) * 28}ms` } : undefined}>
          {colour(line)}
        </span>
      ))}
    </pre>
  );
}
