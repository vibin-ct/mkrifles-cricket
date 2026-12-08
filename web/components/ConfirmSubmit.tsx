"use client";

/** A submit button that asks "are you sure?" first. */
export default function ConfirmSubmit({ message, className, label, children }: { message: string; className?: string; label?: string; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      aria-label={label}
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
