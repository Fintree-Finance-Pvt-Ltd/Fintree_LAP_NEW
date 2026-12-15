import { Clock, MapPin, Navigation, Receipt, ShieldCheck, Users } from "lucide-react";
import {
  formatCompactInr,
  formatDateTime,
  formatStatusLabel,
  getStatusBadgeClass,
  OpenCaseButton,
  PaginationBar,
} from "../reportUtils.jsx";

export function HubSpokeTab({ data }) {
  const rows = data?.hubSpokeReport || [];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
        <h2 className="text-base font-bold text-slate-900">
          Hub & Spoke Performance Scorecard ({rows.length})
        </h2>
        <p className="text-xs text-slate-500">
          Location-level breakdown of team headcount, locked accounts, logins, partner routing, and attendance days.
        </p>
      </div>

      <div className="divide-y divide-slate-100 md:hidden">
        {rows.map((row, idx) => (
          <div key={`${row.hubName}-${row.spokeName}-${idx}`} className="space-y-2.5 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-900">{row.hubName}</div>
                <div className="text-xs text-slate-500">{row.spokeName}</div>
              </div>
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 tabular-nums">
                {row.conversionRatePct}% conv
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs tabular-nums">
              <div>
                <div className="text-slate-500">Team</div>
                <div className="font-bold text-slate-900">{row.userCount}</div>
              </div>
              <div>
                <div className="text-slate-500">Logins</div>
                <div className="font-bold text-blue-600">{row.loginsCount}</div>
              </div>
              <div>
                <div className="text-slate-500">Partner</div>
                <div className="font-bold text-emerald-600">{row.sentToPartner}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Hub</th>
              <th className="px-3 py-3">Spoke</th>
              <th className="px-3 py-3 text-right">Users</th>
              <th className="px-3 py-3 text-right">Locked</th>
              <th className="px-3 py-3 text-right">Attendance Days</th>
              <th className="px-3 py-3 text-right">Leads</th>
              <th className="px-3 py-3 text-right">Logins</th>
              <th className="px-3 py-3 text-right">Pending BM</th>
              <th className="px-3 py-3 text-right">Partner Routed</th>
              <th className="px-3 py-3 text-right">Stale &gt;48h</th>
              <th className="px-3 py-3 text-right">Routed Volume</th>
              <th className="px-4 py-3 text-right">Conv %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {rows.map((row, idx) => (
              <tr key={`${row.hubName}-${row.spokeName}-${idx}`} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-semibold text-slate-900">{row.hubName}</td>
                <td className="px-3 py-3 text-slate-600">{row.spokeName}</td>
                <td className="px-3 py-3 text-right text-slate-700">{row.userCount}</td>
                <td className="px-3 py-3 text-right font-semibold text-rose-600">
                  {row.lockedUsers}
                </td>
                <td className="px-3 py-3 text-right text-slate-700">
                  {row.attendanceDaysTotal}
                </td>
                <td className="px-3 py-3 text-right font-semibold text-slate-900">
                  {row.leadsCreated}
                </td>
                <td className="px-3 py-3 text-right text-slate-700">{row.loginsCount}</td>
                <td className="px-3 py-3 text-right font-semibold text-blue-600">
                  {row.bmPending}
                </td>
                <td className="px-3 py-3 text-right font-semibold text-emerald-600">
                  {row.sentToPartner}
                </td>
                <td className="px-3 py-3 text-right font-semibold text-amber-600">
                  {row.staleCases}
                </td>
                <td className="px-3 py-3 text-right font-semibold text-slate-900">
                  {formatCompactInr(row.routedVolume)}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-800">
                    {row.conversionRatePct}%
                  </span>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={12} className="px-4 py-10 text-center text-slate-400">
                  No Hub / Spoke records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function FieldVisitsTab({ data, onPageChange, loading, navigate }) {
  const visitSummary = data?.visitSummary || {};
  const rmList = data?.rmVisitEfficiency || [];
  const queue = data?.readinessQueue || [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Total Visits</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
            {visitSummary.totalVisits ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Completed Visits</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600">
            {visitSummary.completedVisits ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Draft / Pending</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600">
            {visitSummary.draftVisits ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Geo-Tagged Visits</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-blue-600">
            {visitSummary.geoTaggedVisits ?? 0}
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-6">
          <Navigation className="h-4 w-4 text-blue-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">RM Field Visit & Travel Efficiency</h2>
            <p className="text-xs text-slate-500">
              Visits completed, GPS geotag compliance, and travel distance logged via attendance tracking.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">RM</th>
                <th className="px-3 py-3">Hub / Spoke</th>
                <th className="px-3 py-3 text-right">Total Visits</th>
                <th className="px-3 py-3 text-right">Completed</th>
                <th className="px-3 py-3 text-right">Geo-Tagged</th>
                <th className="px-4 py-3 text-right">Travel Distance (km)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rmList.map((r) => (
                <tr key={r.userId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{r.name}</td>
                  <td className="px-3 py-3 text-slate-600">
                    {r.hubName} / {r.spokeName}
                  </td>
                  <td className="px-3 py-3 text-right text-slate-700">{r.totalVisits}</td>
                  <td className="px-3 py-3 text-right font-semibold text-emerald-600">
                    {r.completedVisits}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-blue-600">
                    {r.geoTaggedVisits}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">
                    {r.distanceKm} km
                  </td>
                </tr>
              ))}
              {!rmList.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No field visit data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-6">
          <MapPin className="h-4 w-4 text-emerald-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Active Case Visit & KYC Readiness Queue ({data?.pagination?.total ?? queue.length})
            </h2>
            <p className="text-xs text-slate-500">
              Open RM/BM cases showing completed field visits and uploaded documents readiness.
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
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Completed Visits</th>
                <th className="px-3 py-3 text-right">Docs Uploaded</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {queue.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.leadId}</td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-slate-800">{c.applicant}</div>
                    <div className="text-[11px] text-slate-400">{c.productName}</div>
                  </td>
                  <td className="px-3 py-3 text-slate-700">{c.rmName}</td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(c.status)}`}
                    >
                      {formatStatusLabel(c.status)}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span
                      className={`font-semibold ${
                        c.visitCount > 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {c.visitCount}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span
                      className={`font-semibold ${
                        c.documentCount >= 8 ? "text-emerald-600" : "text-amber-600"
                      }`}
                    >
                      {c.documentCount}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <OpenCaseButton onClick={() => navigate(`/applications/${c.id}`)} />
                  </td>
                </tr>
              ))}
              {!queue.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No active cases in queue.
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

export function AgingSlaTab({ data, onPageChange, loading, navigate }) {
  const aging = data?.agingSummary || {};
  const rows = data?.bottleneckCases || [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">0–24 Hours</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600">
            {aging.bucket0To24h ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">24–48 Hours</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-blue-600">
            {aging.bucket24To48h ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">48–72 Hours</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600">
            {aging.bucket48To72h ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">72h+ Critical</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-rose-600">
            {aging.bucket72hPlus ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Avg BM TAT</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
            {aging.avgBmTatHours ?? 0}h
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-6">
          <Clock className="h-4 w-4 text-amber-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Oldest Open Bottleneck Cases ({data?.pagination?.total ?? rows.length})
            </h2>
            <p className="text-xs text-slate-500">
              Sorted oldest-updated first so managers can immediately unblock stalled leads.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Lead ID</th>
                <th className="px-3 py-3">Applicant & Product</th>
                <th className="px-3 py-3">Owner RM</th>
                <th className="px-3 py-3">Current Status</th>
                <th className="px-3 py-3 text-right">Idle Age</th>
                <th className="px-3 py-3">Readiness</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.leadId}</td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-slate-800">{c.applicant}</div>
                    <div className="text-[11px] text-slate-400">
                      {c.productName} · {formatCompactInr(c.amount)}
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
                  <td className="px-3 py-3 text-right">
                    <span
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        c.idleHours >= 72
                          ? "bg-rose-50 text-rose-700"
                          : c.idleHours >= 48
                            ? "bg-amber-50 text-amber-700"
                            : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {c.idleHours}h
                    </span>
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    {c.visitCount} visit(s) · {c.documentCount} doc(s)
                  </td>
                  <td className="px-4 py-3 text-right">
                    <OpenCaseButton onClick={() => navigate(`/applications/${c.id}`)} />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No open bottleneck cases found.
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

export function ClaimsLeavesTab({ data, onPageChange, loading }) {
  const claimsSummary = data?.claimsSummary || {};
  const claimsRows = data?.claimsRows || [];
  const leavesSummary = data?.leavesSummary || {};
  const leavesRows = data?.leavesRows || [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Total Claims</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
            {formatCompactInr(claimsSummary.totalAmount)}
          </div>
          <div className="mt-1 text-xs text-slate-500">{claimsSummary.totalCount ?? 0} claim(s)</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Pending Approval</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600">
            {formatCompactInr(claimsSummary.pendingAmount)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Approved / Paid</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600">
            {formatCompactInr(claimsSummary.approvedAmount)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Paid: {formatCompactInr(claimsSummary.paidAmount)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Leave Requests</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-blue-600">
            {leavesSummary.totalLeaves ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {leavesSummary.pendingLeaves ?? 0} pending · {leavesSummary.totalLeaveDays ?? 0} days
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-6">
          <Receipt className="h-4 w-4 text-blue-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Expense Claims Ledger</h2>
            <p className="text-xs text-slate-500">
              Field travel, fuel, hotel, and expense claims with approval & payout status.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Claim #</th>
                <th className="px-3 py-3">User & Hub</th>
                <th className="px-3 py-3">Category & Title</th>
                <th className="px-3 py-3">Expense Date</th>
                <th className="px-3 py-3 text-right">Amount</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3">Approver / Payout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {claimsRows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.claimNumber}</td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-slate-800">{c.userName}</div>
                    <div className="text-[11px] text-slate-400">{c.hubName}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-slate-800">{c.title}</div>
                    <div className="text-[11px] text-slate-400">{c.category}</div>
                  </td>
                  <td className="px-3 py-3 text-slate-600">{c.expenseDate}</td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">
                    {formatCompactInr(c.amount)}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(c.status)}`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>{c.approverName || "Pending"}</div>
                    <div className="text-[11px] text-slate-400">Payment: {c.paymentStatus}</div>
                  </td>
                </tr>
              ))}
              {!claimsRows.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No expense claims in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
          <h2 className="text-base font-bold text-slate-900">Team Leave MIS</h2>
          <p className="text-xs text-slate-500">
            Leave requests, leave types, duration, and manager approval history.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">User & Hub</th>
                <th className="px-3 py-3">Leave Type</th>
                <th className="px-3 py-3">Dates</th>
                <th className="px-3 py-3 text-right">Days</th>
                <th className="px-3 py-3">Reason</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3">Approved By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {leavesRows.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{l.userName}</div>
                    <div className="text-[11px] text-slate-400">{l.hubName}</div>
                  </td>
                  <td className="px-3 py-3 font-medium text-slate-700">{l.leaveType}</td>
                  <td className="px-3 py-3 text-slate-600">
                    {l.startDate} to {l.endDate}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">
                    {l.totalDays}
                  </td>
                  <td className="max-w-xs truncate px-3 py-3 text-slate-600" title={l.reason}>
                    {l.reason}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(l.status)}`}
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{l.approvedByName || "Pending"}</td>
                </tr>
              ))}
              {!leavesRows.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No leave records in this period.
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

export function TeamAccessTab({ data, onPageChange, loading }) {
  const scorecard = data?.teamScorecard || [];
  const accessRows = data?.userAccessRows || [];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-6">
          <Users className="h-4 w-4 text-blue-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Manager Hierarchy Scorecard ({scorecard.length})
            </h2>
            <p className="text-xs text-slate-500">
              Team size, locked users, total sourced leads, and partner conversions rolled up by reporting manager.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Reporting Manager</th>
                <th className="px-3 py-3 text-right">Team Size</th>
                <th className="px-3 py-3 text-right">Locked Users</th>
                <th className="px-3 py-3 text-right">Team Leads</th>
                <th className="px-3 py-3 text-right">Partner Routed</th>
                <th className="px-3 py-3 text-right">Team Volume</th>
                <th className="px-4 py-3 text-right">Conv %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {scorecard.map((m, idx) => (
                <tr key={m.managerId || `mgr-${idx}`} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{m.managerName}</td>
                  <td className="px-3 py-3 text-right text-slate-700">{m.teamSize}</td>
                  <td className="px-3 py-3 text-right font-semibold text-rose-600">
                    {m.lockedUsers}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">
                    {m.teamLeads}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-emerald-600">
                    {m.teamRouted}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">
                    {formatCompactInr(m.teamVolume)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-800">
                      {m.conversionRatePct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 sm:px-6">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              User Master, Product Assignment & 30-Day Activity Audit ({data?.pagination?.total ?? accessRows.length})
            </h2>
            <p className="text-xs text-slate-500">
              Spots missing product assignments, unmapped reporting managers, and dormant accounts.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">User & Mobile</th>
                <th className="px-3 py-3">Roles</th>
                <th className="px-3 py-3">Assigned Products</th>
                <th className="px-3 py-3">Manager & Hub</th>
                <th className="px-3 py-3">Health Flags</th>
                <th className="px-4 py-3">Last Activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {accessRows.map((u) => (
                <tr key={u.userId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-[11px] text-slate-500">{u.mobile}</div>
                  </td>
                  <td className="px-3 py-3 text-slate-700">{(u.roles || []).join(", ")}</td>
                  <td className="px-3 py-3">
                    {u.products?.length ? (
                      <div className="flex flex-wrap gap-1">
                        {u.products.map((p) => (
                          <span
                            key={p}
                            className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700"
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-amber-600">No products assigned</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    <div>Mgr: {u.managerName}</div>
                    <div className="text-[11px] text-slate-400">
                      {u.hubName} / {u.spokeName}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {u.isLoginLocked && (
                        <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Locked
                        </span>
                      )}
                      {u.missingManager && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          No Manager
                        </span>
                      )}
                      {u.inactive30d && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          Dormant 30d
                        </span>
                      )}
                      {!u.isLoginLocked && !u.missingManager && !u.inactive30d && (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Healthy
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-500">
                    {formatDateTime(u.lastActivityAt)}
                  </td>
                </tr>
              ))}
              {!accessRows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No user records found.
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
