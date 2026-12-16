interface InlineMetaProps {
  /** Metadata items separated by `·`. Pre-joined `·` strings are also split cleanly. */
  parts: Array<string | null | undefined | false>;
  className?: string;
  align?: 'left' | 'center' | 'right';
}

function normalizeMetaParts(parts: Array<string | null | undefined | false>): string[] {
  const out: string[] = [];
  for (const raw of parts) {
    if (!raw) continue;
    const segments = raw
      .split(/\s*·\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    out.push(...segments);
  }
  return out;
}

/**
 * Renders `·`-separated metadata (dates, venues, time windows, round pacing)
 * so atomic tokens like "Sun, Dec 20" or "3:00 - 5:00 PM" never split mid-token
 * across lines. For left-aligned lists, wrapped lines also hide dangling dots.
 */
export function InlineMeta({ parts, className = '', align = 'left' }: InlineMetaProps) {
  const items = normalizeMetaParts(parts);
  if (items.length === 0) return null;

  if (align === 'left') {
    return (
      <div className={`overflow-x-clip ${className}`}>
        <div className="flex flex-wrap items-baseline gap-y-0.5 -ml-3.5">
          {items.map((item, idx) => (
            <span
              key={`${idx}-${item}`}
              className={`inline-flex items-baseline before:content-['·'] before:w-3.5 before:shrink-0 before:text-center before:tracking-normal before:opacity-60 ${
                item.length <= 32 ? 'whitespace-nowrap' : 'break-words'
              }`}
            >
              {item}
            </span>
          ))}
        </div>
      </div>
    );
  }

  const justifyClass = align === 'right' ? 'justify-end' : 'justify-center';

  return (
    <div className={`flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 ${justifyClass} ${className}`}>
      {items.map((item, idx) => (
        <span
          key={`${idx}-${item}`}
          className={`inline-flex items-baseline gap-1.5 ${
            item.length <= 32 ? 'whitespace-nowrap' : 'break-words'
          }`}
        >
          {idx > 0 && (
            <span aria-hidden="true" className="opacity-60">
              ·
            </span>
          )}
          <span>{item}</span>
        </span>
      ))}
    </div>
  );
}
