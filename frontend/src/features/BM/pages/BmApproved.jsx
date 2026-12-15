import { useEffect, useMemo, useState } from "react";
import { FaChevronRight, FaHandshake, FaSearch, FaSyncAlt } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import { bmApi } from "../bmApi.js";

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value ?? 0));

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
};

export default function BMApproved() {
  const navigate = useNavigate();

  const [applications, setApplications] = useState([]);
  const [search, setSearch] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadApplications = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await bmApi.getApproved();
      const payload =
        response?.data?.applications ??
        response?.data?.data?.applications ??
        response?.data?.data ??
        response?.data ??
        [];

      const approvedApplications = Array.isArray(payload)
        ? payload.filter((app) => String(app.status || "").toUpperCase() === "BM_APPROVED")
        : [];

      setApplications(approvedApplications);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Unable to load BM-approved partner cases.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApplications();
  }, []);

  const partnerOptions = useMemo(() => {
    const map = new Map();
    applications.forEach((app) => {
      if (app.sentToPartnerId && app.sentToPartnerName) {
        map.set(String(app.sentToPartnerId), app.sentToPartnerName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [applications]);

  const filteredApplications = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return applications.filter((app) => {
      if (partnerFilter !== "ALL" && String(app.sentToPartnerId || "") !== partnerFilter) {
        return false;
      }
      if (!keyword) return true;
      return [
        app.applicationNumber,
        app.customerName,
        app.mobileNumber,
        app.panNumber,
        app.rmName,
        app.sentToPartnerName,
        app.productName,
        app.propertyCity,
      ].some((value) => String(value ?? "").toLowerCase().includes(keyword));
    });
  }, [applications, search, partnerFilter]);

  return (
    <div className="w-full space-y-5 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Approved Leads — Sent to Partners
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            {applications.length} BM-approved leads routed to onboarded lending partners.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/bmReview"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Pending BM Queue
          </Link>
          <button
            type="button"
            onClick={loadApplications}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-50"
          >
            <FaSyncAlt className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lead ID, customer, RM, partner..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-8 pr-3 text-sm text-slate-800 outline-none focus:border-[#2563eb] focus:bg-white"
          />
        </div>

        <select
          value={partnerFilter}
          onChange={(e) => setPartnerFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-[#2563eb] sm:w-56"
        >
          <option value="ALL">All Partners ({applications.length})</option>
          {partnerOptions.map((pt) => (
            <option key={pt.id} value={pt.id}>
              {pt.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
            Loading approved leads...
          </div>
        ) : filteredApplications.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
            No approved partner leads found.
          </div>
        ) : (
          filteredApplications.map((app) => (
            <div
              key={`approved-mobile-${app.id}`}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {app.applicationNumber || `APP-${app.id}`}
                  </p>
                  <p className="text-sm font-medium text-slate-800">{app.customerName || "—"}</p>
                  <p className="text-xs text-slate-500">
                    RM: {app.rmName || "—"} • {formatCurrency(app.requestedAmount)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <FaHandshake size={10} /> {app.sentToPartnerName || "Partner Pending"}
                </span>
              </div>
              {app.bmRemarks && (
                <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
                  {app.bmRemarks}
                </p>
              )}
              <button
                type="button"
                onClick={() => navigate(`/bmReview/${app.id}`)}
                className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                View / Change Partner <FaChevronRight size={9} />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="px-4 py-3">Lead / Product</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">RM</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Onboarded Partner</th>
                <th className="px-4 py-3">Sent Date</th>
                <th className="px-4 py-3">BM Remarks</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                    Loading approved leads...
                  </td>
                </tr>
              ) : filteredApplications.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                    No approved partner leads found.
                  </td>
                </tr>
              ) : (
                filteredApplications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {app.applicationNumber || `APP-${app.id}`}
                      </div>
                      <div className="text-xs text-slate-500">
                        {app.productName || app.productCode || "Standard LAP"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-800">{app.customerName || "—"}</div>
                      <div className="text-xs text-slate-500">{app.mobileNumber || "—"}</div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">{app.rmName || "—"}</td>
                    <td className="px-4 py-3.5 text-right font-semibold text-slate-900">
                      {formatCurrency(app.requestedAmount)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        <FaHandshake size={10} />
                        {app.sentToPartnerName || "Not Assigned"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {formatDate(app.sentToPartnerAt || app.bmDecidedAt || app.updatedAt)}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3.5 text-xs text-slate-600" title={app.bmRemarks || ""}>
                      {app.bmRemarks || "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/bmReview/${app.id}`)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8]"
                      >
                        Manage <FaChevronRight size={9} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
