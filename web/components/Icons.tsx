type P = { className?: string; title?: string };
const base = (title?: string) =>
  title ? { role: "img", "aria-label": title } : { "aria-hidden": true as const };

const S = ({ className = "h-5 w-5", title, children, w = 1.8 }: P & { children: React.ReactNode; w?: number }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" className={className} {...base(title)}>
    {children}
  </svg>
);

export const Calendar = (p: P) => (<S {...p}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" /></S>);
export const Users = (p: P) => (<S {...p}><path d="M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1" /><circle cx="9.5" cy="8" r="3.5" /><path d="M21 20v-1a4 4 0 0 0-3-3.9M15.5 4.6a3.5 3.5 0 0 1 0 6.8" /></S>);
export const Lock = (p: P) => (<S {...p}><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></S>);
export const Unlock = (p: P) => (<S {...p}><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 7.6-1.7" /></S>);
export const More = (p: P) => (<S {...p} w={2.6}><path d="M5.5 12h.01M12 12h.01M18.5 12h.01" /></S>);
export const Search = (p: P) => (<S {...p} w={2}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></S>);
export const Send = (p: P) => (<S {...p}><path d="M21 3L10 14" /><path d="M21 3l-7 18-4-7-7-4z" /></S>);
export const Pencil = (p: P) => (<S {...p}><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></S>);
export const Chevron = (p: P) => (<S {...p} w={2}><path d="M9 6l6 6-6 6" /></S>);
export const Back = (p: P) => (<S {...p} w={2}><path d="M15 6l-6 6 6 6" /></S>);
export const Plus = (p: P) => (<S {...p} w={2}><path d="M12 5v14M5 12h14" /></S>);
export const Check = (p: P) => (<S {...p} w={3}><path d="M5 12.5l4.5 4.5L19 7" /></S>);
export const Download = (p: P) => (<S {...p}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></S>);
export const Cloud = (p: P) => (<S {...p}><path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18z" /><path d="M12 11v5M9.5 13.5 12 11l2.5 2.5" /></S>);
export const Trash = (p: P) => (<S {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></S>);
export const DoubleCheck = (p: P) => (<S {...p} w={2.2}><path d="M3 12.5l4 4L15 8.5M10 16.5l1 1L21 7" /></S>);
export const Bat = ({ className = "h-4 w-4", title, color }: P & { color?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke={color ?? "currentColor"} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={`${color ? "" : "text-club"} ${className}`} {...base(title)}>
    <path d="M13 4.5l6.5 6.5-8 8a2 2 0 0 1-2.8 0l-3.7-3.7a2 2 0 0 1 0-2.8z" /><path d="M5.5 18.5L3 21" />
  </svg>
);
export const Ball = ({ className = "h-4 w-4", title, color }: P & { color?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke={color ?? "currentColor"} strokeWidth={1.8} strokeLinecap="round" className={`${color ? "" : "text-club-red"} ${className}`} {...base(title)}>
    <circle cx="12" cy="12" r="8" /><path d="M8.5 5.2c1.8 2 1.8 11.6 0 13.6M15.5 5.2c-1.8 2-1.8 11.6 0 13.6" />
  </svg>
);

export function RoleIcons({ role, className }: { role: string; className?: string }) {
  if (!role) return null;
  return (
    <span className="inline-flex items-center gap-0.5" title={role === "both" ? "All-rounder" : role === "bat" ? "Batter" : "Bowler"}>
      {role !== "ball" && <Bat className={`h-4 w-4 shrink-0 ${className ?? ""}`} />}
      {role !== "bat" && <Ball className={`h-4 w-4 shrink-0 ${className ?? ""}`} />}
    </span>
  );
}

export function WhatsAppIcon({ className = "h-4 w-4 text-[#25D366]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4 5.2 5.2 0 0 0 3.2.7 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}
