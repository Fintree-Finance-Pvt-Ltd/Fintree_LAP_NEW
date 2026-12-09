import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  FaCheckCircle,
  FaClock,
  FaFileAlt,
  FaLock,
  FaLockOpen,
  FaSitemap,
  FaUsers,
} from "react-icons/fa";
import { useAuth } from "../../../hooks/useAuth";
import { dashboardApi } from "../dashboardApi";

function formatInr(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

function PunchPill({ state }) {
  if (state === "PUNCHED_IN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
        <FaCheckCircle /> Active
      </span>
    );
  }
  if (state === "ENDED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
        Ended
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
      <FaClock /> Not Punched In
    </span>
  );
}

export default function ManagerOverviewDashboard({
  title = "Operational Dashboard",
  subtitle,
}) {
  const { user } = useAuth();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["dashboard-overview", user?.id],
    queryFn: dashboardApi.overview,
  });

  const payload = data?.data ?? data ?? {};
  const metrics = payload.metrics ?? {};
  const teamSummary = payload.teamSummary ?? {};
  const teamMembers = payload.teamMembers ?? [];
  const recentCases = payload.recentCases ?? [];

  const regionText =
    [user?.stateName, user?.countryName].filter(Boolean).join(", ") ||
    user?.location ||
    "Organization";

  const cards = [
    {
      label: "Total Leads",
      value: metrics.totalCases ?? 0,
      accent: "text-blue-600 bg-blue-50 border-blue-100",
    },
    {
      label: "BM Pending",
      value: metrics.bmPendingCases ?? 0,
      accent: "text-rose-600 bg-rose-50 border-rose-100",
    },
    {
      label: "In Pipeline",
      value: metrics.inPipelineCases ?? 0,
      accent: "text-indigo-600 bg-indigo-50 border-indigo-100",
    },
    {
      label: "Conversion",
      value: `${metrics.conversionRate ?? 0}%`,
      accent: "text-emerald-600 bg-emerald-50 border-emerald-100",
    },
    {
      label: "Punched In Today",
      value: `${teamSummary.punchedInToday ?? 0}/${teamSummary.totalTeamMembers ?? 0}`,
      accent: "text-teal-600 bg-teal-50 border-teal-100",
    },
    {
      label: "Unlock Approvals",
      value: teamSummary.pendingUnlockRequests ?? 0,
      accent: "text-amber-600 bg-amber-50 border-amber-100",
    },
  ];

  return (
    <div className="space-y-5 pb-8 sm:space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0f2942] via-[#1a4cb0] to-[#2575fc] p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl lg:text-3xl">
              {title}
            </h2>
            <p className="mt-1 text-xs text-blue-100/90 sm:text-sm">
              Welcome {user?.name || "User"} • {subtitle || regionText}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/unlock-approvals"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-amber-400 px-4 text-xs font-bold text-slate-950 shadow-sm hover:bg-amber-300"
            >
              <FaLockOpen />
              Unlock Approvals ({teamSummary.pendingUnlockRequests ?? 0})
            </Link>
            <Link
              to="/admin/hierarchy"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/20"
            >
              <FaSitemap />
              Hierarchy
            </Link>
            <button
              type="button"
              onClick={() => refetch()}
              className="h-10 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/20"
            >
              Refresh
            </button>
          </div>
        </div>
      </section>

      {/* Mobile-first 2-column metric grid */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border p-4 shadow-xs ${card.accent}`}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {card.label}
            </div>
            <div className="mt-1.5 text-2xl font-extrabold sm:text-3xl">
              {isLoading ? "—" : card.value}
            </div>
          </div>
        ))}
      </section>

      {/* Team Attendance & Lock Status */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FaUsers className="text-indigo-600" />
            <h3 className="text-base font-bold text-slate-800">
              Team Punch-In &amp; Lock Status
            </h3>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            Locked: {teamSummary.lockedAccountsCount ?? 0} • Not Punched In: {teamSummary.notPunchedInToday ?? 0}
          </span>
        </div>

        {teamMembers.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">
            No team members in scope yet.
          </p>
        ) : (
          <>
            {/* Mobile card layout */}
            <div className="space-y-3 md:hidden">
              {teamMembers.map((member) => (
                <div
                  key={member.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-800">{member.name}</div>
                      <div className="text-xs text-indigo-600">{member.mobile}</div>
                      <div className="text-[11px] text-slate-500">
                        {member.roleName || member.roleCode}
                        {member.stateName ? ` • ${member.stateName}` : ""}
                      </div>
                    </div>
                    <PunchPill state={member.punchState} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                    <span>Leads: <strong>{member.caseCount}</strong></span>
                    {member.isLoginLocked && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                        <FaLock /> Locked
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                    <th className="p-3">Member</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">State</th>
                    <th className="p-3">Today Punch-In</th>
                    <th className="p-3">Leads</th>
                    <th className="p-3">ID Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teamMembers.map((member) => (
                    <tr key={member.id} className="hover:bg-slate-50/70">
                      <td className="p-3">
                        <div className="font-bold text-slate-800">{member.name}</div>
                        <div className="text-xs text-indigo-600">{member.mobile}</div>
                      </td>
                      <td className="p-3 text-slate-700">
                        {member.roleName || member.roleCode}
                      </td>
                      <td className="p-3 text-slate-600">{member.stateName || "-"}</td>
                      <td className="p-3">
                        <PunchPill state={member.punchState} />
                      </td>
                      <td className="p-3 font-bold text-slate-800">{member.caseCount}</td>
                      <td className="p-3">
                        {member.isLoginLocked ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                            <FaLock /> Locked
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                            Active
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Recent Cases */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FaFileAlt className="text-indigo-600" />
            <h3 className="text-base font-bold text-slate-800">Recent Cases in Scope</h3>
          </div>
          <Link to="/my-leads" className="text-xs font-bold text-indigo-600 hover:underline">
            View All Leads
          </Link>
        </div>

        {recentCases.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">No applications yet.</p>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {recentCases.map((c) => (
                <Link
                  key={c.id}
                  to={`/applications/${c.id}`}
                  className="block rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-indigo-600">
                      {c.applicationNumber}
                    </span>
                    <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {c.stage} • {c.status}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-800">{c.customerName}</div>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span>RM: {c.rmName}</span>
                    <span className="font-bold text-slate-800">{formatInr(c.requestedAmount)}</span>
                  </div>
                </Link>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                    <th className="p-3">Case #</th>
                    <th className="p-3">Applicant</th>
                    <th className="p-3">Requested</th>
                    <th className="p-3">Stage</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">RM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentCases.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-bold text-indigo-600">
                        <Link to={`/applications/${c.id}`} className="hover:underline">
                          {c.applicationNumber}
                        </Link>
                      </td>
                      <td className="p-3 font-semibold text-slate-800">{c.customerName}</td>
                      <td className="p-3 font-bold text-slate-800">{formatInr(c.requestedAmount)}</td>
                      <td className="p-3">{c.stage}</td>
                      <td className="p-3">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                          {c.status}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600">{c.rmName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
