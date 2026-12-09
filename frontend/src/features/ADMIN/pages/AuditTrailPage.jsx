import { useCallback, useEffect, useState } from "react";
import { FaHistory, FaSyncAlt } from "react-icons/fa";
import { apiClient } from "../../../services/apiClient";

const ACTIONS = [
  "ALL",
  "UNLOCK_APPROVED",
  "UNLOCK_REJECTED",
  "UNLOCK_REQUEST_SUBMITTED",
  "ACCOUNT_LOCKED_MISSED_PUNCH_OUT",
  "MANAGER_REASSIGNED",
  "REPORTING_MANAGER_CHANGED",
  "LEADS_REASSIGNED",
  "USER_DEACTIVATED",
  "USER_REACTIVATED",
  "PASSWORD_RESET_OTP",
  "PASSWORD_CHANGED",
  "CLAIM_SUBMITTED",
  "CLAIM_APPROVED",
  "CLAIM_REJECTED",
  "CLAIM_CANCELLED",
  "CLAIM_DELETED",
  "CLAIM_PAYMENT_UPDATED",
  "LEAVE_APPLIED",
  "LEAVE_APPROVED",
  "LEAVE_REJECTED",
  "LEAVE_CANCELLED",
];

export default function AuditTrailPage() {
  const [logs, setLogs] = useState([]);
  const [action, setAction] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadLogs = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await apiClient.get("/audit/logs", {
        params: { action, limit: 100 },
      });
      const list = res?.data?.data ?? res?.data ?? res ?? [];
      setLogs(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err?.message || "Unable to load audit trail.");
    } finally {
      setLoading(false);
    }
  }, [action]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-5 pb-10">
      <section className="rounded-3xl bg-gradient-to-r from-[#0f2942] via-[#1a4cb0] to-[#2575fc] p-5 text-white shadow-lg sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/20 bg-white/10 text-xl">
              <FaHistory />
            </div>
            <div>
              <h1 className="text-xl font-extrabold sm:text-3xl">Audit Trail</h1>
              <p className="mt-1 text-xs text-blue-100/90 sm:text-sm">
                Security, attendance lock/unlock approvals, lead transfers &amp; hierarchy changes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="h-10 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white outline-none"
            >
              {ACTIONS.map((a) => (
                <option key={a} value={a} className="bg-[#0f2942] text-white">
                  {a.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadLogs}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/20"
            >
              <FaSyncAlt /> Refresh
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {error}
        </div>
      )}

      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Loading audit logs...
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No audit events recorded for this filter.
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-2 font-bold text-slate-800">
                    {log.actorName || "System"}{" "}
                    {log.actorMobile ? `(${log.actorMobile})` : ""}
                  </div>
                  <div className="mt-1 text-slate-500">
                    Entity: {log.entityName} {log.entityId ? `#${log.entityId}` : ""}
                  </div>
                  {log.snapshot && (
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-white p-2 text-[11px] text-slate-600">
                      {JSON.stringify(log.snapshot, null, 2)}
                    </pre>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-extrabold uppercase text-slate-500">
                    <th className="p-3.5">Action</th>
                    <th className="p-3.5">Performed By</th>
                    <th className="p-3.5">Entity</th>
                    <th className="p-3.5">Details</th>
                    <th className="p-3.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="align-top hover:bg-slate-50/60">
                      <td className="p-3.5">
                        <span className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                          {log.action}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-800">
                          {log.actorName || "System"}
                        </div>
                        {log.actorMobile && (
                          <div className="text-xs text-indigo-600">{log.actorMobile}</div>
                        )}
                      </td>
                      <td className="p-3.5 text-xs text-slate-600">
                        {log.entityName} {log.entityId ? `#${log.entityId}` : ""}
                      </td>
                      <td className="max-w-md p-3.5 text-xs text-slate-600">
                        {log.snapshot ? (
                          <pre className="max-h-28 overflow-auto rounded-lg bg-slate-50 p-2 text-[11px]">
                            {JSON.stringify(log.snapshot, null, 2)}
                          </pre>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="whitespace-nowrap p-3.5 text-xs text-slate-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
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
