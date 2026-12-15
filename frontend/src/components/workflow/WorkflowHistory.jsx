function formatRoleOrAction(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return raw
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatDateTime(value) {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getActionTone(action) {
  const s = String(action || "").toUpperCase();
  if (s.includes("APPROV") || s.includes("PARTNER")) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (s.includes("REJECT")) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  if (s.includes("QUERY")) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  if (s.includes("SUBMIT")) {
    return "border-blue-200 bg-blue-50 text-blue-700";
  }
  return "border-slate-200 bg-slate-100 text-slate-700";
}

export default function WorkflowHistory({ items = [] }) {
  if (!items.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs font-medium text-slate-400">
        No audit logs recorded yet.
      </div>
    );
  }

  return (
    <div className="relative space-y-4 border-l-2 border-slate-200 pl-4">
      {items.map((item, idx) => {
        const fromLabel = item.fromRole || item.fromStage || "";
        const toLabel = item.toRole || item.toStage || "";
        const transitionText =
          fromLabel && toLabel
            ? fromLabel === toLabel
              ? fromLabel
              : `${fromLabel} → ${toLabel}`
            : fromLabel || toLabel || "Workflow Event";

        const actionLabel = formatRoleOrAction(item.action);
        const timestamp = formatDateTime(item.createdAt || item.created_at);

        return (
          <div
            key={item.id ?? idx}
            className="relative rounded-xl border border-slate-100 bg-slate-50/70 p-3"
          >
            <span className="absolute -left-[23px] top-3.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-600" />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                {transitionText}
              </span>

              {actionLabel && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getActionTone(item.action)}`}
                >
                  {actionLabel}
                </span>
              )}
            </div>

            {item.remarks && (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                {item.remarks}
              </p>
            )}

            {(item.actionByName || timestamp) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  {item.actionByName ? `By ${item.actionByName}` : ""}
                </span>
                <span>{timestamp}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
