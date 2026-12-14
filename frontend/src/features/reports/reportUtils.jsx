import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";

export function unwrapApiData(response) {
  return response?.data?.data ?? response?.data ?? response ?? {};
}

export function formatDateInput(date) {
  return date.toISOString().split("T")[0];
}

export function formatCompactInr(value) {
  const amount = Number(value) || 0;
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2).replace(/\.00$/, "")} Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2).replace(/\.00$/, "")} L`;
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTime(value) {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateOnly(value) {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function getStatusBadgeClass(status) {
  const s = String(status || "").toUpperCase();
  if (s === "BM_APPROVED" || s === "APPROVED" || s === "PAID") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (s === "BM_PENDING" || s === "SUBMITTED_TO_BM" || s === "PROCESSING") {
    return "border-blue-200 bg-blue-50 text-blue-700";
  }
  if (s === "BM_QUERY" || s === "PENDING") {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  if (s === "BM_REJECTED" || s === "REJECTED" || s === "CANCELLED") {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  return "border-slate-200 bg-slate-50 text-slate-700";
}

export function formatStatusLabel(status) {
  const s = String(status || "").toUpperCase();
  const map = {
    DRAFT: "Draft",
    LEAD_CREATED: "Lead Created",
    IN_PROGRESS: "In Progress",
    SUBMITTED_TO_BM: "Submitted to BM",
    BM_PENDING: "Pending BM",
    BM_QUERY: "BM Query",
    BM_APPROVED: "Sent to Partner",
    BM_REJECTED: "BM Rejected",
  };
  return map[s] || s.replaceAll("_", " ") || "Unknown";
}

export function OpenCaseButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-600"
    >
      Open <ArrowUpRight className="h-3.5 w-3.5" />
    </button>
  );
}

export function PaginationBar({ pagination, onPageChange, loading }) {
  const page = Number(pagination?.page) || 1;
  const limit = Number(pagination?.limit) || 25;
  const total = Number(pagination?.total) || 0;
  const totalPages = Number(pagination?.totalPages) || 0;

  if (total <= 0) return null;

  const startItem = (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, total);

  return (
    <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="text-xs text-slate-500 tabular-nums">
        Showing <span className="font-semibold text-slate-800">{startItem}</span>–
        <span className="font-semibold text-slate-800">{endItem}</span> of{" "}
        <span className="font-semibold text-slate-800">{total}</span> records
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={loading || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        <span className="px-2 text-xs font-semibold text-slate-700 tabular-nums">
          Page {page} / {Math.max(1, totalPages)}
        </span>
        <button
          type="button"
          disabled={loading || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
