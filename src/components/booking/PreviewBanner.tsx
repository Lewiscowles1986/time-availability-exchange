// A conspicuous marker for non-production builds published by the Pages workflow.
// Preview builds set VITE_PREVIEW=true and VITE_PREVIEW_LABEL=<branch>, so anyone
// looking at a PR preview knows it is not the real app.
const preview = import.meta.env["VITE_PREVIEW"] === "true";
const label = import.meta.env["VITE_PREVIEW_LABEL"];
const ref = import.meta.env["VITE_DEPLOYED_REF"];

export function PreviewBanner() {
  if (!preview) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 bg-amber-400 px-4 py-1.5 text-center text-sm font-medium text-amber-950"
    >
      <span>Preview build{label ? `: ${label}` : ""}</span>
      {ref ? <span className="font-mono text-xs opacity-70">{ref.slice(0, 7)}</span> : null}
      <span className="opacity-70">— not the live app</span>
    </div>
  );
}
