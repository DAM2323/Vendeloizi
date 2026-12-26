"use client";

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-t-2 border-ink font-bold">
      {label}
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className="relative h-8 w-14 shrink-0 rounded-control border-2 border-ink bg-paper transition-colors peer-checked:bg-tarp peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink after:absolute after:inset-y-0.5 after:left-0.5 after:w-6 after:bg-ink after:transition-transform peer-checked:after:translate-x-6 peer-checked:after:bg-chalk motion-reduce:after:transition-none"
      />
    </label>
  );
}
