import { useEffect, useState } from 'react';

type Props = {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  ariaLabel?: string;
  onCommit: (next: number) => void;
};

/**
 * Draft-buffered numeric field so backspacing/retyping never gets immediately
 * overwritten by clamping rules.
 */
export default function NumberField({
  value,
  min,
  max,
  step = 0.5,
  disabled,
  ariaLabel,
  onCommit,
}: Props) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || raw.trim() === '') {
      setDraft(String(value));
      return;
    }
    let next = parsed;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    if (next !== value) onCommit(Number(next.toFixed(9)));
    setDraft(String(Number(next.toFixed(9))));
  };

  return (
    <input
      type="number"
      className="wb-input"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={draft}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        // Stepper arrow clicks fire change without typing mid-number; commit immediately if valid & in range.
        if (raw.trim() !== '' && !raw.endsWith('.') && !raw.endsWith('-')) {
          const parsed = Number(raw);
          if (
            Number.isFinite(parsed)
            && (min === undefined || parsed >= min)
            && (max === undefined || parsed <= max)
            && Math.abs(parsed - value) <= Math.max(step * 1.001, 1e-9)
          ) {
            onCommit(Number(parsed.toFixed(9)));
          }
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          setDraft(String(value));
          setFocused(false);
          event.currentTarget.blur();
        }
      }}
    />
  );
}
