"use client";

/** A submit button that asks "are you sure?" first. */
export default function ConfirmSubmit({ message, className, label, name, value, children }: { message: string; className?: string; label?: string; name?: string; value?: string; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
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
