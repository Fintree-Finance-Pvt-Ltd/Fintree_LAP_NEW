import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import {
  formatCompactInr,
  formatDateOnly,
  formatDateTime,
  formatStatusLabel,
  getStatusBadgeClass,
  OpenCaseButton,
  PaginationBar,
} from "../reportUtils.jsx";

const CASE_STATUS_FILTERS = [
  { id: "ALL", label: "All Cases" },
  { id: "RM_WORKING", label: "RM Working" },
  { id: "BM_PENDING", label: "With BM" },
  { id: "BM_QUERY", label: "BM Query" },
  { id: "ROUTED", label: "Sent to Partner" },
  { id: "BM_REJECTED", label: "Rejected" },
  { id: "STALE", label: "Stale > 48h" },
];

const LOCK_STATUS_FILTERS = [
  { id: "ALL", label: "All Requests" },
  { id: "PENDING", label: "Pending" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
];

export function RmCasesTab({
  data,
  caseStatusFilter,
  onCaseStatusChange,
  onPageChange,
  loading,
  navigate,
}) {
  const rmList = data?.rmCasesReport || [];
  const ledger = data?.caseLedger || [];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              RM Case Logins & Conversion Summary
            </h2>
            <p className="text-xs text-slate-500">
              SQL-aggregated RM lead sourcing, BM pipeline, partner routing, and conversion rate.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {rmList.length} RM(s)
          </span>
        </div>

        <div className="divide-y divide-slate-100 md:hidden">
          {rmList.map((rm) => (
            <div key={rm.userId} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">
                    {rm.name}
                    {rm.isLoginLocked && (
                      <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                        Locked
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {rm.hubName} · {rm.spokeName}
                  </div>
                </div>
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 tabular-nums">
                  {rm.conversionRatePct}% conv
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs tabular-nums">
                <div>
                  <div className="text-slate-500">Leads</div>
                  <div className="font-bold text-slate-900">{rm.leadsCreated}</div>
                </div>
                <div>
                  <div className="text-slate-500">With BM</div>
                  <div className="font-bold text-blue-600">{rm.submittedToBm}</div>
                </div>
                <div>
                  <div className="text-slate-500">Partner</div>
                  <div className="font-bold text-emerald-600">{rm.sentToPartner}</div>
                </div>
                <div>
                  <div className="text-slate-500">Query</div>
                  <div className="font-bold text-amber-600">{rm.bmQuery}</div>
                </div>
                <div>
                  <div className="text-slate-500">Rejected</div>
                  <div className="font-bold text-rose-600">{rm.rejected}</div>
                </div>
                <div>
                  <div className="text-slate-500">Stale 48h</div>
                  <div className="font-bold text-amber-700">{rm.staleOver48h}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">RM / User</th>
                <th className="px-3 py-3">Hub / Spoke</th>
                <th className="px-3 py-3 text-right">Leads</th>
                <th className="px-3 py-3 text-right">Logins</th>
                <th className="px-3 py-3 text-right">RM Working</th>
                <th className="px-3 py-3 text-right">Pending BM</th>
                <th className="px-3 py-3 text-right">BM Query</th>
                <th className="px-3 py-3 text-right">Partner Routed</th>
                <th className="px-3 py-3 text-right">Rejected</th>
                <th className="px-3 py-3 text-right">Stale &gt;48h</th>
                <th className="px-3 py-3 text-right">Routed Volume</th>
                <th className="px-4 py-3 text-right">Conv %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rmList.map((rm) => (
                <tr key={rm.userId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {rm.name}
                      {rm.isLoginLocked && (
                        <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Locked
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {rm.mobile} · Mgr: {rm.managerName}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    <div>{rm.hubName}</div>
                    <div className="text-[11px] text-slate-400">{rm.spokeName}</div>
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">
                    {rm.leadsCreated}
                  </td>
                  <td className="px-3 py-3 text-right text-slate-700">{rm.loginsCount}</td>
                  <td className="px-3 py-3 text-right text-slate-700">{rm.rmWorking}</td>
                  <td className="px-3 py-3 text-right font-semibold text-blue-600">
                    {rm.submittedToBm}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-amber-600">
                    {rm.bmQuery}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-emerald-600">
                    {rm.sentToPartner}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-rose-600">
                    {rm.rejected}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-amber-700">
                    {rm.staleOver48h}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">
                    {formatCompactInr(rm.approvedVolume)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-800">
                      {rm.conversionRatePct}%
                    </span>
                  </td>
                </tr>
              ))}
              {!rmList.length && (
                <tr>
                  <td colSpan={12} className="px-4 py-10 text-center text-slate-400">
                    No RM records match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Case Login Ledger ({data?.pagination?.total ?? ledger.length})
            </h2>
            <p className="text-xs text-slate-500">
              Server-paginated ledger with visit & document readiness and idle duration.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CASE_STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onCaseStatusChange(f.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  caseStatusFilter === f.id
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100 md:hidden">
          {ledger.map((c) => (
            <div key={c.id} className="space-y-2.5 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{c.leadId}</div>
                  <div className="text-sm font-medium text-slate-800">{c.applicant}</div>
                  <div className="text-xs text-slate-500">
                    {c.productName} · {formatCompactInr(c.amount)}
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(c.status)}`}
                >
                  {formatStatusLabel(c.status)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>RM: {c.rmName}</span>
                <span>
                  {c.visitCount} visit(s) · {c.documentCount} doc(s)
                </span>
              </div>

              {c.isStale && (
                <div className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                  <Clock className="h-3 w-3" /> Idle {c.idleHours}h
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">
                  {c.partnerName ? `Partner: ${c.partnerName}` : formatDateOnly(c.createdAt)}
                </span>
                <OpenCaseButton onClick={() => navigate(`/applications/${c.id}`)} />
              </div>
            </div>
          ))}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Lead & Date</th>
                <th className="px-3 py-3">Applicant</th>
                <th className="px-3 py-3">Product & Amount</th>
                <th className="px-3 py-3">RM & Location</th>
                <th className="px-3 py-3">Readiness</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Partner / BM Remarks</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {ledger.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{c.leadId}</div>
                    <div className="text-[11px] text-slate-400">
                      {formatDateOnly(c.createdAt)}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-slate-800">{c.applicant}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.mobile} · {c.pan}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-slate-900">
                      {formatCompactInr(c.amount)}
                    </div>
                    <div className="text-[11px] text-slate-500">{c.productName}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-slate-800">{c.rmName}</div>
                    <div className="text-[11px] text-slate-400">
                      {c.hubName} / {c.spokeName}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    <div>
                      {c.visitCount} visit(s) · {c.documentCount} doc(s)
                    </div>
                    {c.isStale && (
                      <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                        Idle {c.idleHours}h
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(c.status)}`}
                    >
                      {formatStatusLabel(c.status)}
                    </span>
                  </td>
                  <td className="max-w-xs px-3 py-3 text-slate-600">
                    {c.partnerName && (
                      <div className="font-semibold text-emerald-700">
                        Routed: {c.partnerName}
                      </div>
                    )}
                    {c.bmRemarks ? (
                      <div className="truncate text-[11px] text-slate-500" title={c.bmRemarks}>
                        {c.bmRemarks}
                      </div>
                    ) : !c.partnerName ? (
                      <span className="text-slate-400">—</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <OpenCaseButton onClick={() => navigate(`/applications/${c.id}`)} />
                  </td>
                </tr>
              ))}
              {!ledger.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No matching cases found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          pagination={data?.pagination}
          onPageChange={onPageChange}
          loading={loading}
        />
      </section>
    </div>
  );
}

export function UserWorkTab({ data, onPageChange, loading }) {
  const rows = data?.userWorkReport || [];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
        <h2 className="text-base font-bold text-slate-900">
          User Portal Work & Attendance Activity ({data?.pagination?.total ?? rows.length})
        </h2>
        <p className="text-xs text-slate-500">
          Attendance punch-ins, logged hours, GPS distance, leads, visits, documents, and audit actions.
        </p>
      </div>

      <div className="divide-y divide-slate-100 md:hidden">
        {rows.map((u) => (
          <div key={u.userId} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-900">{u.name}</div>
                <div className="text-xs text-slate-500">
                  {(u.roles || []).join(", ")} · {u.hubName}
                </div>
              </div>
              {u.isLoginLocked ? (
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                  Locked
                </span>
              ) : u.liveNow ? (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Live Today
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {u.attendanceDays}d logged
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs tabular-nums">
              <div>
                <div className="text-slate-500">Hours</div>
                <div className="font-bold text-slate-900">{u.totalWorkHoursDisplay}</div>
              </div>
              <div>
                <div className="text-slate-500">Distance</div>
                <div className="font-bold text-slate-900">{u.totalDistanceKm} km</div>
              </div>
              <div>
                <div className="text-slate-500">Auto-End</div>
                <div className="font-bold text-rose-600">{u.autoEndedCount}</div>
              </div>
              <div>
                <div className="text-slate-500">Leads</div>
                <div className="font-bold text-blue-600">{u.leadsCreated}</div>
              </div>
              <div>
                <div className="text-slate-500">Visits/Docs</div>
                <div className="font-bold text-slate-900">
                  {u.visitsLogged}/{u.documentsUploaded}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Actions</div>
                <div className="font-bold text-slate-900">{u.portalActionsCount}</div>
              </div>
            </div>
            <div className="text-[11px] text-slate-500">
              Last portal activity: {formatDateTime(u.lastPortalActivityAt)}
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">User & Role</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Days / Sessions</th>
              <th className="px-3 py-3 text-right">Missed Punch-Out</th>
              <th className="px-3 py-3 text-right">Work Hours</th>
              <th className="px-3 py-3 text-right">Distance (km)</th>
              <th className="px-3 py-3 text-right">Leads</th>
              <th className="px-3 py-3 text-right">Visits</th>
              <th className="px-3 py-3 text-right">Docs</th>
              <th className="px-3 py-3 text-right">Portal Actions</th>
              <th className="px-4 py-3">Last Activity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {rows.map((u) => (
              <tr key={u.userId} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{u.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {(u.roles || []).join(", ")} · {u.hubName}
                  </div>
                </td>
                <td className="px-3 py-3">
                  {u.isLoginLocked ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
                      <Lock className="h-3 w-3" /> Locked
                    </span>
                  ) : u.liveNow ? (
                    <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      Live Today
                    </span>
                  ) : u.isActive ? (
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                      Active
                    </span>
                  ) : (
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-400">
                      Inactive
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-right text-slate-700">
                  {u.attendanceDays}d / {u.totalSessions}
                </td>
                <td className="px-3 py-3 text-right">
                  <span className={u.autoEndedCount > 0 ? "font-semibold text-rose-600" : "text-slate-400"}>
                    {u.autoEndedCount}
                  </span>
                </td>
                <td className="px-3 py-3 text-right font-semibold text-slate-900">
                  {u.totalWorkHoursDisplay}
                </td>
                <td className="px-3 py-3 text-right text-slate-700">{u.totalDistanceKm}</td>
                <td className="px-3 py-3 text-right font-semibold text-blue-600">
                  {u.leadsCreated}
                </td>
                <td className="px-3 py-3 text-right text-slate-700">{u.visitsLogged}</td>
                <td className="px-3 py-3 text-right text-slate-700">{u.documentsUploaded}</td>
                <td className="px-3 py-3 text-right font-semibold text-slate-900">
                  {u.portalActionsCount}
                </td>
                <td className="px-4 py-3 text-[11px] text-slate-500">
                  {formatDateTime(u.lastPortalActivityAt)}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={11} className="px-4 py-10 text-center text-slate-400">
                  No user activity records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        pagination={data?.pagination}
        onPageChange={onPageChange}
        loading={loading}
      />
    </section>
  );
}

export function LocksUnlocksTab({
  data,
  lockStatusFilter,
  onLockStatusChange,
  onPageChange,
  loading,
}) {
  const lockedUsers = data?.currentlyLockedUsers || [];
  const unlockRequests = data?.unlockRequests || [];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-rose-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Currently Locked Accounts ({lockedUsers.length})
              </h2>
              <p className="text-xs text-slate-500">
                Users blocked from login due to missed End-Work punch-out until manager approval.
              </p>
            </div>
          </div>
          <div className="text-xs font-medium text-slate-500 tabular-nums">
            Total lock events in range: {data?.totalLockEventsCount ?? 0}
          </div>
        </div>

        {!lockedUsers.length ? (
          <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            No users are currently locked in this scope.
          </div>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 sm:p-5">
            {lockedUsers.map((u) => (
              <div
                key={u.userId}
                className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/40 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-xs text-slate-500">
                      {u.mobile} · {u.hubName}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                      u.unlockRequestStatus === "PENDING"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {u.unlockRequestStatus === "PENDING" ? "Unlock Pending" : "No Request Yet"}
                  </span>
                </div>
                <p className="text-xs text-rose-700">{u.lockedReason}</p>
                <div className="flex flex-wrap justify-between gap-2 pt-1 text-[11px] text-slate-500">
                  <span>Approver: {u.pendingApproverName}</span>
                  <span>Locked: {formatDateTime(u.lockedAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2">
            <Unlock className="h-4 w-4 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Unlock Requests & Audit Log ({data?.pagination?.total ?? unlockRequests.length})
              </h2>
              <p className="text-xs text-slate-500">
                Full trail of unlock requests, assigned approvers, and unlock/reject decisions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {LOCK_STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onLockStatusChange(f.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  lockStatusFilter === f.id
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100 md:hidden">
          {unlockRequests.map((r) => (
            <div key={r.id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{r.userName}</div>
                  <div className="text-xs text-slate-500">
                    Missed Date: {r.missedDate} · {r.hubName}
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(r.status)}`}
                >
                  {r.status}
                </span>
              </div>
              <p className="text-xs text-slate-700">{r.requestReason}</p>
              <div className="text-[11px] text-slate-500">
                Approver: {r.approverName}
                {r.approvedByName ? ` · Decided by ${r.approvedByName} (${formatDateTime(r.approvedAt)})` : ""}
              </div>
            </div>
          ))}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-3 py-3">Missed Date</th>
                <th className="px-3 py-3">Request Reason</th>
                <th className="px-3 py-3">Assigned Approver</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Decided By</th>
                <th className="px-4 py-3">Remarks & Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {unlockRequests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{r.userName}</div>
                    <div className="text-[11px] text-slate-500">
                      {r.userMobile} · {r.hubName}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-medium text-slate-800">{r.missedDate}</td>
                  <td className="max-w-xs px-3 py-3 text-slate-600">{r.requestReason}</td>
                  <td className="px-3 py-3 text-slate-700">{r.approverName}</td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(r.status)}`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-slate-700">
                    {r.approvedByName || "Pending"}
                    {r.approvedAt && (
                      <div className="text-[11px] text-slate-400">
                        {formatDateTime(r.approvedAt)}
                      </div>
                    )}
                  </td>
                  <td className="max-w-xs px-4 py-3 text-slate-600">
                    <div>{r.approvalRemarks || "—"}</div>
                    <div className="text-[11px] text-slate-400">
                      Requested: {formatDateTime(r.createdAt)}
                    </div>
                  </td>
                </tr>
              ))}
              {!unlockRequests.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No unlock requests recorded for the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          pagination={data?.pagination}
          onPageChange={onPageChange}
          loading={loading}
        />
      </section>
    </div>
  );
}

export function BmPartnerTab({ data, onPageChange, loading, navigate }) {
  const partners = data?.partnerDispatchReport || [];
  const products = data?.productBreakdown || [];
  const remarksRows = data?.bmRemarksReport || [];

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
            <h2 className="text-base font-bold text-slate-900">Partner Dispatch MIS</h2>
            <p className="text-xs text-slate-500">
              Cases approved by BM and forwarded to onboarded lending partners.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Partner</th>
                  <th className="px-3 py-3 text-right">Cases Routed</th>
                  <th className="px-3 py-3 text-right">Volume</th>
                  <th className="px-3 py-3 text-right">Avg Ticket</th>
                  <th className="px-4 py-3">Last Routed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {partners.map((p, idx) => (
                  <tr key={p.partnerId || `p-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.partnerName}</div>
                      <div className="text-[11px] text-slate-400">{p.partnerCode}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-emerald-600">
                      {p.casesRouted}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-900">
                      {formatCompactInr(p.totalVolume)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600">
                      {formatCompactInr(p.avgTicket)}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {formatDateOnly(p.lastRoutedAt)}
                    </td>
                  </tr>
                ))}
                {!partners.length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No cases routed to partners in this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
            <h2 className="text-base font-bold text-slate-900">Product-wise Login Breakdown</h2>
            <p className="text-xs text-slate-500">
              Lead volume and conversion split across active products.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-3 py-3 text-right">Leads</th>
                  <th className="px-3 py-3 text-right">With BM</th>
                  <th className="px-3 py-3 text-right">Query</th>
                  <th className="px-3 py-3 text-right">Partner</th>
                  <th className="px-4 py-3 text-right">Volume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {products.map((prod, idx) => (
                  <tr key={prod.productId || `prod-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{prod.productName}</div>
                      <div className="text-[11px] text-slate-400">{prod.productCode}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-900">
                      {prod.totalLeads}
                    </td>
                    <td className="px-3 py-3 text-right text-blue-600">{prod.bmPending}</td>
                    <td className="px-3 py-3 text-right text-amber-600">{prod.bmQuery}</td>
                    <td className="px-3 py-3 text-right font-semibold text-emerald-600">
                      {prod.sentToPartner}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatCompactInr(prod.totalVolume)}
                    </td>
                  </tr>
                ))}
                {!products.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No product login data available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-6">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              BM Queries & Rejections Log ({data?.pagination?.total ?? remarksRows.length})
            </h2>
            <p className="text-xs text-slate-500">
              Review why cases were returned to RMs or rejected by BMs.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Lead ID</th>
                <th className="px-3 py-3">Applicant</th>
                <th className="px-3 py-3">RM</th>
                <th className="px-3 py-3">Decision</th>
                <th className="px-3 py-3">BM Remarks</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {remarksRows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.leadId}</td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-slate-800">{c.applicant}</div>
                    <div className="text-[11px] text-slate-400">
                      {formatCompactInr(c.amount)}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-700">{c.rmName}</td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(c.status)}`}
                    >
                      {formatStatusLabel(c.status)}
                    </span>
                  </td>
                  <td className="max-w-md px-3 py-3 text-slate-600">
                    {c.bmRemarks || "No remarks logged"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <OpenCaseButton onClick={() => navigate(`/applications/${c.id}`)} />
                  </td>
                </tr>
              ))}
              {!remarksRows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No BM queries or rejections in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          pagination={data?.pagination}
          onPageChange={onPageChange}
          loading={loading}
        />
      </section>
    </div>
  );
}
