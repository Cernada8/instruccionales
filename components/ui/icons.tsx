const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const Play = () => (
  <svg viewBox="0 0 24 24" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>
);
export const Plus = () => <svg {...base} aria-hidden><path d="M12 5v14M5 12h14" /></svg>;
export const Child = () => <svg {...base} aria-hidden><path d="M5 5v8a3 3 0 0 0 3 3h11M15 12l4 4-4 4" /></svg>;
export const Sibling = () => <svg {...base} aria-hidden><path d="M5 7h10M5 17h10M19 14v6M16 17h6" /></svg>;
export const Trash = () => <svg {...base} aria-hidden><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>;
export const Undo = () => <svg {...base} aria-hidden><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg>;
export const Redo = () => <svg {...base} aria-hidden><path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" /></svg>;
export const Center = () => <svg {...base} aria-hidden><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /><circle cx="12" cy="12" r="2.5" /></svg>;
export const Download = () => <svg {...base} aria-hidden><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>;
export const Upload = () => <svg {...base} aria-hidden><path d="M12 20V9M7 14l5-5 5 5M5 4h14" /></svg>;
export const Close = () => <svg {...base} aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>;
export const Expand = () => <svg {...base} aria-hidden><path d="M4 10V4h6M20 14v6h-6M4 4l6 6M20 20l-6-6" /></svg>;
export const Shrink = () => <svg {...base} aria-hidden><path d="M10 4v6H4M14 20v-6h6M4 4l6 6M20 20l-6-6" /></svg>;
export const Copy = () => <svg {...base} aria-hidden><rect x="8" y="8" width="12" height="12" /><path d="M16 8V4H4v12h4" /></svg>;
export const Panel = () => <svg {...base} aria-hidden><rect x="3" y="4" width="18" height="16" /><path d="M15 4v16" /></svg>;
export const Link_ = () => <svg {...base} aria-hidden><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>;

export const Search = () => <svg {...base} aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;
export const User = () => <svg {...base} aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1-4 4-6 7.5-6s6.500 2 7.500 6" /></svg>;
export const Brain = () => <svg {...base} aria-hidden><path d="M4 12a8 8 0 0 1 14-5.300M20 12a8 8 0 0 1-14 5.300" /><path d="M18.500 3v4h-4M5.500 21v-4h4" /></svg>;
export const Share = () => <svg {...base} aria-hidden><circle cx="6" cy="12" r="2.500" /><circle cx="17.500" cy="6" r="2.500" /><circle cx="17.500" cy="18" r="2.500" /><path d="m8.300 10.900 7-3.700M8.300 13.100l7 3.700" /></svg>;
export const More = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.800" /><circle cx="12" cy="12" r="1.800" /><circle cx="19" cy="12" r="1.800" /></svg>;
export const List = () => <svg {...base} aria-hidden><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4.500 6h.01M4.500 12h.01M4.500 18h.01" strokeWidth={2.500} /></svg>;
export const Map_ = () => <svg {...base} aria-hidden><rect x="9" y="9.500" width="6" height="5" /><path d="M9 12H6V6H3M6 12v6H3M15 12h3V6h3M18 12v6h3" /></svg>;
export const Fold = () => <svg {...base} aria-hidden><path d="m8 4 4 4 4-4M8 20l4-4 4 4M4 12h16" /></svg>;
export const Unfold = () => <svg {...base} aria-hidden><path d="m8 8 4-4 4 4M8 16l4 4 4-4M4 12h16" /></svg>;
export const Loop = () => <svg {...base} aria-hidden><path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1" /></svg>;
export const Restore = () => <svg {...base} aria-hidden><path d="M4 5v5h5" /><path d="M4.600 10A8 8 0 1 1 4 13.500M12 8v4.500l3 2" /></svg>;
export const Check = () => <svg {...base} aria-hidden><path d="m5 12.500 4.500 4.500L19 7.500" /></svg>;
