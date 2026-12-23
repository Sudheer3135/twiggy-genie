// Hand-drawn SVGs in one stroke style. They are decoration, so screen readers skip them unless a label is given.
import type { ReactNode } from "react";

// The Genie mark: a katori (small bowl) whose steam is the genie.
export const Mark = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M4 17h24a12 9.5 0 0 1-8 9v2h-8v-2a12 9.5 0 0 1-8-9Z" fill="var(--color-ink)" />
    <path d="M16 14c-5-3 4.5-5 .5-10.5 6.5 3 5 8.5-.5 10.5Z" fill="var(--color-saffron)" />
  </svg>
);

const Line = ({ children }: { children: ReactNode }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const SendIcon = () => <Line><path d="M10 16V4M4.5 9.5 10 4l5.5 5.5" /></Line>;
export const MicIcon = () => <Line><rect x="7.5" y="3" width="5" height="9" rx="2.5" /><path d="M4.5 10a5.5 5.5 0 0 0 11 0M10 15.5V18" /></Line>;
export const PlusIcon = () => <Line><path d="M10 4v12M4 10h12" /></Line>;
export const MinusIcon = () => <Line><path d="M4 10h12" /></Line>;
export const CloseIcon = () => <Line><path d="m5 5 10 10M15 5 5 15" /></Line>;
export const CheckIcon = () => <Line><path d="m4 10.5 4 4 8-9" /></Line>;
export const EditIcon = () => <Line><path d="M4 16h3l8.5-8.5-3-3L4 13v3Z" /></Line>;

// The square mark that every Indian food packet carries.
const MARKS = { veg: ["Veg", "var(--color-veg)"], egg: ["Contains egg", "var(--color-egg)"], nonveg: ["Non-veg", "var(--color-nonveg)"] } as const;
export function FoodMark({ type }: { type: keyof typeof MARKS }) {
  const [label, color] = MARKS[type];
  return (
    <svg className="inline-block shrink-0" width="16" height="16" viewBox="0 0 16 16" role="img" aria-label={label}>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke={color} strokeWidth="1.75" />
      {type === "nonveg" ? <path d="M8 4.5 12 11.5H4Z" fill={color} /> : <circle cx="8" cy="8" r="3.5" fill={color} />}
    </svg>
  );
}
