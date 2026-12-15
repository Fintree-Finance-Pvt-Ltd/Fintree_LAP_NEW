import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  FaCheckCircle,
  FaClock,
  FaExclamationTriangle,
  FaHandshake,
  FaLock,
  FaSearch,
  FaSitemap,
  FaSyncAlt,
  FaUsers,
} from "react-icons/fa";
import { Link } from "react-router-dom";
import { useAuth } from "../../../hooks/useAuth";
import { dashboardApi } from "../dashboardApi";

function formatInr(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

function formatShortDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function formatIdleAge(hours) {
  const h = Number(hours || 0);
  if (h < 1) return "Just now";
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  return `${days}d ${h % 24}h ago`;
}

function PunchPill({ state }) {
  if (state === "PUNCHED_IN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
        <FaCheckCircle size={10} /> Active
      </span>
    );
  }
  if (state === "ENDED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
        Ended
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
      <FaClock size={10} /> Not Punched In
    </span>
  );
}

function LeadStatusBadge({ status, partnerName }) {
  const s = String(status || "").toUpperCase();
  if (s === "BM_APPROVED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
        <FaHandshake size={10} /> {partnerName ? `Sent: ${partnerName}` : "BM Approved"}
      </span>
    );
  }
  if (s === "BM_PENDING" || s === "SUBMITTED_TO_BM") {
    return (
      <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
        BM Pending
      </span>
    );
  }
  if (s === "BM_QUERY") {
    return (
      <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
        BM Query (RM)
      </span>
    );
  }
  if (s === "BM_REJECTED" || s === "REJECTED") {
    return (
      <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
      {s.replace(/_/g, " ") || "Draft"}
    </span>
  );
}

const TRACKER_TABS = [
  { key: "ALL", label: "All Leads" },
  { key: "RM_WORKING", label: "RM Working" },
  { key: "BM_PENDING", label: "Pending BM" },
  { key: "BM_QUERY", label: "BM Query" },
  { key: "SENT_PARTNER", label: "Sent to Partner" },
  { key: "REJECTED", label: "Rejected" },
  { key: "STALE", label: "Idle > 48h" },
];

export default function ManagerOverviewDashboard({
  title = "Lead, RM & BM Control Tower",
  subtitle,
}) {
  const { user } = useAuth();
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["dashboard-overview", user?.id],
    queryFn: dashboardApi.overview,
  });

  const [leadFilter, setLeadFilter] = useState("ALL");
  const [selectedRmId, setSelectedRmId] = useState("ALL");
  const [search, setSearch] = useState("");

  const payload = data?.data ?? data ?? {};
  const metrics = payload.metrics ?? {};
  const teamSummary = payload.teamSummary ?? {};
  const partnerSummary = payload.partnerSummary ?? [];
  const teamMembers = payload.teamMembers ?? [];
  const recentCases = useMemo(
    () => payload.recentCases ?? [],
    [payload.recentCases],
  );

  const regionText =
    [user?.stateName, user?.countryName].filter(Boolean).join(", ") ||
    user?.location ||
    "Organization";

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentCases.filter((item) => {
      const s = String(item.status || "").toUpperCase();

      if (leadFilter === "RM_WORKING" && !["DRAFT", "LEAD_CREATED", "IN_PROGRESS"].includes(s)) {
        return false;
      }
      if (leadFilter === "BM_PENDING" && !["BM_PENDING", "SUBMITTED_TO_BM"].includes(s)) {
        return false;
      }
      if (leadFilter === "BM_QUERY" && s !== "BM_QUERY") {
        return false;
      }
      if (leadFilter === "SENT_PARTNER" && s !== "BM_APPROVED") {
        return false;
      }
      if (leadFilter === "REJECTED" && !["BM_REJECTED", "REJECTED"].includes(s)) {
        return false;
      }
      if (leadFilter === "STALE" && !item.isStale) {
        return false;
      }
      if (selectedRmId !== "ALL" && String(item.rmId || "") !== selectedRmId) {
        return false;
      }
      if (!q) return true;
      return [
        item.applicationNumber,
        item.customerName,
        item.mobile,
        item.rmName,
        item.productName,
        item.sentToPartnerName,
      ].some((v) => String(v ?? "").toLowerCase().includes(q));
    });
  }, [recentCases, leadFilter, selectedRmId, search]);

  const jumpToLeadSection = (filterKey) => {
    setLeadFilter(filterKey);
    const el = document.getElementById("lead-tracker-section");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {title}
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            {subtitle || `Monitor RM lead progress, BM approvals, and partner dispatches across ${regionText}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/bmReview"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 text-xs font-semibold text-white hover:bg-[#1d4ed8]"
          >
            BM Review ({metrics.bmPendingCases ?? 0})
          </Link>
          <Link
            to="/bmApproved"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FaHandshake className="text-emerald-600" />
            Sent to Partners ({metrics.sentToPartnerCases ?? metrics.approvedCases ?? 0})
          </Link>
          <Link
            to="/admin/hierarchy"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FaSitemap />
            Hierarchy
          </Link>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FaSyncAlt className={isFetching ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {/* Recommendation — What to do next */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Recommendation — What to do next
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-5 py-2.5">What&apos;s happening</th>
                <th className="px-5 py-2.5">Why / details</th>
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              <tr>
                <td className="px-5 py-3 font-semibold text-slate-800">
                  {metrics.bmPendingCases ?? 0} lead(s) pending BM review
                </td>
                <td className="px-5 py-3 text-slate-500">
                  Review documents &amp; visits, then approve to an onboarded partner or raise a query.
                </td>
                <td className="px-5 py-3 text-right">
                  <Link to="/bmReview" className="font-semibold text-[#2563eb] hover:underline">
                    Open BM Queue →
                  </Link>
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-semibold text-slate-800">
                  {metrics.staleCasesCount ?? 0} open lead(s) untouched for &gt; 48 hours
                </td>
                <td className="px-5 py-3 text-slate-500">
                  RMs have pending drafts, visits, or queries with no update for 2+ days.
                </td>
                <td className="px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => jumpToLeadSection("STALE")}
                    className="font-semibold text-[#2563eb] hover:underline"
                  >
                    Filter stale leads →
                  </button>
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-semibold text-slate-800">
                  {metrics.bmQueryCases ?? 0} lead(s) returned with BM query
                </td>
                <td className="px-5 py-3 text-slate-500">
                  Track whether RMs are fixing returned queries and re-submitting promptly.
                </td>
                <td className="px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => jumpToLeadSection("BM_QUERY")}
                    className="font-semibold text-[#2563eb] hover:underline"
                  >
                    Filter BM queries →
                  </button>
                </td>
              </tr>
              {(teamSummary.pendingUnlockRequests ?? 0) > 0 && (
                <tr>
                  <td className="px-5 py-3 font-semibold text-amber-800">
                    {teamSummary.pendingUnlockRequests} user account unlock request(s) pending
                  </td>
                  <td className="px-5 py-3 text-slate-500">
                    Blocked users from missed punch-out need manager approval to resume work.
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Link to="/unlock-approvals" className="font-semibold text-[#2563eb] hover:underline">
                      Open unlock approvals →
                    </Link>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Insight — Key Numbers + Partner Routing */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-2">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Insight — Key Numbers
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-2.5">Metric</th>
                  <th className="px-5 py-2.5 text-right">Value</th>
                  <th className="px-5 py-2.5">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                <tr>
                  <td className="px-5 py-2.5 font-semibold text-slate-800">Total Leads</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-slate-900">
                    {isLoading ? "—" : metrics.totalCases ?? 0}
                  </td>
                  <td className="px-5 py-2.5 text-slate-500">
                    {formatInr(metrics.totalRequestedAmount)} total requested
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-2.5 font-semibold text-slate-800">RM Working (Draft / Visits / Docs)</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-slate-900">
                    {isLoading ? "—" : metrics.rmWorkingCases ?? 0}
                  </td>
                  <td className="px-5 py-2.5 text-slate-500">In progress with RM before BM submission</td>
                </tr>
                <tr>
                  <td className="px-5 py-2.5 font-semibold text-slate-800">Pending BM Review</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-[#2563eb]">
                    {isLoading ? "—" : metrics.bmPendingCases ?? 0}
                  </td>
                  <td className="px-5 py-2.5 text-slate-500">Awaiting BM approval or query</td>
                </tr>
                <tr>
                  <td className="px-5 py-2.5 font-semibold text-slate-800">BM Approved &amp; Sent to Partner</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-emerald-700">
                    {isLoading ? "—" : metrics.approvedCases ?? 0}
                  </td>
                  <td className="px-5 py-2.5 text-slate-500">
                    {metrics.conversionRate ?? 0}% approval rate
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-2.5 font-semibold text-slate-800">Rejected</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-rose-600">
                    {isLoading ? "—" : metrics.rejectedCases ?? 0}
                  </td>
                  <td className="px-5 py-2.5 text-slate-500">—</td>
                </tr>
                <tr>
                  <td className="px-5 py-2.5 font-semibold text-slate-800">Team Punched In Today</td>
                  <td className="px-5 py-2.5 text-right font-semibold text-slate-900">
                    {teamSummary.punchedInToday ?? 0} / {teamSummary.totalTeamMembers ?? 0}
                  </td>
                  <td className="px-5 py-2.5 text-slate-500">
                    Locked: {teamSummary.lockedAccountsCount ?? 0} • Not Punched In: {teamSummary.notPunchedInToday ?? 0}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Partner Dispatch Breakdown */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Onboarded Partners</h2>
            <Link to="/bmApproved" className="text-xs font-semibold text-[#2563eb] hover:underline">
              View All
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {partnerSummary.length === 0 ? (
              <p className="p-5 text-xs text-slate-400">No active onboarded partners found.</p>
            ) : (
              partnerSummary.map((pt) => (
                <div key={pt.partnerId} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">{pt.partnerName}</p>
                    <p className="text-[11px] text-slate-400">{pt.partnerCode}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-emerald-700">{pt.leadCount} leads</p>
                    <p className="text-[11px] text-slate-500">{formatInr(pt.totalAmount)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* RM & BM Work Accountability Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FaUsers className="text-[#2563eb]" />
            <h2 className="text-sm font-semibold text-slate-900">
              RM &amp; BM Work Accountability (Lead Progress &amp; Attendance)
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Click a member row to filter leads below
          </span>
        </div>

        {teamMembers.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No team members in scope yet.</p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-3 p-4 md:hidden">
              {teamMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedRmId(String(m.id));
                    jumpToLeadSection("ALL");
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{m.name}</div>
                      <div className="text-xs text-slate-500">
                        {m.roleName || m.roleCode} • {m.mobile}
                      </div>
                    </div>
                    <PunchPill state={m.punchState} />
                  </div>
                  <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center text-[11px]">
                    <div className="rounded bg-white p-1.5 border border-slate-200/70">
                      <span className="block text-slate-400">Total</span>
                      <span className="font-bold text-slate-800">{m.caseCount}</span>
                    </div>
                    <div className="rounded bg-white p-1.5 border border-slate-200/70">
                      <span className="block text-slate-400">Working</span>
                      <span className="font-bold text-slate-800">{m.rmWorkingCount ?? 0}</span>
                    </div>
                    <div className="rounded bg-white p-1.5 border border-slate-200/70">
                      <span className="block text-slate-400">BM Pend</span>
                      <span className="font-bold text-blue-700">{m.bmPendingCount ?? 0}</span>
                    </div>
                    <div className="rounded bg-white p-1.5 border border-slate-200/70">
                      <span className="block text-slate-400">Partner</span>
                      <span className="font-bold text-emerald-700">{m.approvedPartnerCount ?? 0}</span>
                    </div>
                  </div>
                  {m.staleCount > 0 && (
                    <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                      <FaExclamationTriangle size={10} /> {m.staleCount} lead(s) idle &gt; 48h
                    </p>
                  )}
                </button>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 font-medium text-slate-500">
                    <th className="px-4 py-3">User</th>
                    <th className="px-3 py-3">Punch Today</th>
                    <th className="px-3 py-3 text-right">Total</th>
                    <th className="px-3 py-3 text-right">RM Working</th>
                    <th className="px-3 py-3 text-right">With Visits</th>
                    <th className="px-3 py-3 text-right">With Docs</th>
                    <th className="px-3 py-3 text-right">Pending BM</th>
                    <th className="px-3 py-3 text-right">BM Query</th>
                    <th className="px-3 py-3 text-right">Sent Partner</th>
                    <th className="px-3 py-3 text-right">Idle &gt;48h</th>
                    <th className="px-4 py-3 text-right">Last Lead Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teamMembers.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => {
                        setSelectedRmId(String(m.id));
                        jumpToLeadSection("ALL");
                      }}
                      className={`cursor-pointer hover:bg-blue-50/40 ${
                        selectedRmId === String(m.id) ? "bg-blue-50/60" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          {m.name}
                          {m.isLoginLocked && (
                            <span title="Account locked">
                              <FaLock className="text-rose-500" size={10} />
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.roleName || m.roleCode} • {m.mobile}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <PunchPill state={m.punchState} />
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">{m.caseCount}</td>
                      <td className="px-3 py-3 text-right font-medium text-slate-700">{m.rmWorkingCount ?? 0}</td>
                      <td className="px-3 py-3 text-right text-slate-600">{m.visitsDoneCount ?? 0}</td>
                      <td className="px-3 py-3 text-right text-slate-600">{m.docsUploadedCount ?? 0}</td>
                      <td className="px-3 py-3 text-right font-semibold text-[#2563eb]">{m.bmPendingCount ?? 0}</td>
                      <td className="px-3 py-3 text-right font-semibold text-amber-700">{m.bmQueryCount ?? 0}</td>
                      <td className="px-3 py-3 text-right font-semibold text-emerald-700">{m.approvedPartnerCount ?? 0}</td>
                      <td className="px-3 py-3 text-right">
                        {m.staleCount > 0 ? (
                          <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">
                            {m.staleCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">
                        {formatShortDate(m.lastLeadActivityAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Lead Work Tracker Table */}
      <section
        id="lead-tracker-section"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="space-y-3 border-b border-slate-100 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Lead Progress Tracker ({filteredLeads.length})
              </h2>
              <p className="text-xs text-slate-500">
                Inspect every lead&apos;s visit/document readiness, idle time, BM status, and assigned partner.
              </p>
            </div>
            {selectedRmId !== "ALL" && (
              <button
                type="button"
                onClick={() => setSelectedRmId("ALL")}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                Clear User Filter
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {TRACKER_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setLeadFilter(t.key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    leadFilter === t.key
                      ? "border-[#2563eb] bg-[#2563eb] text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedRmId}
                onChange={(e) => setSelectedRmId(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-[#2563eb]"
              >
                <option value="ALL">All RMs / Users</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.name} ({m.caseCount})
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-56">
                <FaSearch className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search lead, applicant..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-[#2563eb] focus:bg-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Mobile cards */}
        <div className="space-y-3 p-4 md:hidden">
          {filteredLeads.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No leads match these filters.</p>
          ) : (
            filteredLeads.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{c.applicationNumber}</p>
                    <p className="font-medium text-slate-800">{c.customerName}</p>
                    <p className="text-slate-500">RM: {c.rmName} • {formatInr(c.requestedAmount)}</p>
                  </div>
                  <LeadStatusBadge status={c.status} partnerName={c.sentToPartnerName} />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>{c.visitCount} Visits • {c.documentCount} Docs</span>
                  <span className={c.isStale ? "font-semibold text-rose-600" : ""}>
                    Updated {formatIdleAge(c.hoursSinceUpdate)}
                  </span>
                </div>
                <div className="mt-2.5 flex gap-2">
                  <Link
                    to={String(c.status || "").toUpperCase() === "BM_PENDING" ? `/bmReview/${c.id}` : `/applications/${c.id}`}
                    className="flex h-8 flex-1 items-center justify-center rounded-lg bg-[#2563eb] font-semibold text-white"
                  >
                    {String(c.status || "").toUpperCase() === "BM_PENDING" ? "BM Review" : "Open Lead"}
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 font-medium text-slate-500">
                <th className="px-4 py-3">Lead / Product</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Assigned RM</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Work Progress</th>
                <th className="px-4 py-3">Status / Partner</th>
                <th className="px-4 py-3">Last Activity</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-400">
                    No leads match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredLeads.map((c) => {
                  const isBmPending = String(c.status || "").toUpperCase() === "BM_PENDING";
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{c.applicationNumber}</div>
                        <div className="text-[11px] text-slate-400">{c.productName || c.productCode || "Standard"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{c.customerName}</div>
                        <div className="text-[11px] text-slate-400">{c.mobile}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{c.rmName}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatInr(c.requestedAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="mr-1 inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                          {c.visitCount} Visits
                        </span>
                        <span className="inline-flex rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
                          {c.documentCount} Docs
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <LeadStatusBadge status={c.status} partnerName={c.sentToPartnerName} />
                      </td>
                      <td className="px-4 py-3">
                        <span className={c.isStale ? "font-semibold text-rose-600" : "text-slate-500"}>
                          {formatIdleAge(c.hoursSinceUpdate)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={isBmPending ? `/bmReview/${c.id}` : `/applications/${c.id}`}
                          className="font-semibold text-[#2563eb] hover:underline"
                        >
                          {isBmPending ? "Review →" : "Open →"}
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
