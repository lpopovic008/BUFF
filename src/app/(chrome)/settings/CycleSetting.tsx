"use client";

/** A setting's name — the same small capitals a section's has — over against one button showing what it's set to,
 * stepping on to the next of `options` (round to the first again) at each tap. */
export function CycleSetting<T>({
  name,
  options,
  value,
  onChange,
  sound,
}: {
  name: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  /** The button's own sound, if it's not the usual tap's (see SoundEffects). */
  sound?: string;
}) {
  const at = options.findIndex((o) => o.value === value);
  const next = options[(at + 1) % options.length];
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-bold uppercase tracking-wide text-ink-primary">{name}</span>
      {at < 0 ? null : (
        <button
          type="button"
          aria-label={`${name}: ${options[at].label}. Change to ${next.label}`}
          data-sound={sound}
          onClick={() => onChange(next.value)}
          className="min-w-24 bg-[var(--map-tag)] px-3 py-1.5 text-sm font-medium text-[var(--map-tag-ink)] transition-opacity hover:opacity-90 active:scale-95"
        >
          {options[at].label}
        </button>
      )}
    </div>
  );
}
