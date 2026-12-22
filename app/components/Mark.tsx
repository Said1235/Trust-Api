/** The Trust API mark: a quoted passage, highlighted. Same drawing as app/icon.svg. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#12162b" />
      <rect x="7" y="13" width="18" height="6" rx="1" fill="#ffe04a" />
      <path d="M7 11V7h8M25 21v4h-8" fill="none" stroke="#fff" strokeWidth="2.6" />
    </svg>
  );
}
