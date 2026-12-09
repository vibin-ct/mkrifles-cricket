import Shell from "./Shell";

/** Shown the instant a tab is tapped, while the server fetches the page's data. */
export default function PageSkeleton({ section }: { section: "nets" | "team" | "admin" }) {
  return (
    <Shell section={section}>
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
        {[72, 96, 96, 96].map((h, i) => (
          <div key={i} className="glass animate-pulse" style={{ height: h }} />
        ))}
      </div>
    </Shell>
  );
}
