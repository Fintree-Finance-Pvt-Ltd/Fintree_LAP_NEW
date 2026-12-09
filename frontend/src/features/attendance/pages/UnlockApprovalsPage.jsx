import { useCallback, useEffect, useState } from "react";
import {
  FaCheck,
  FaHistory,
  FaLockOpen,
  FaTimes,
  FaUserLock,
} from "react-icons/fa";
import { attendanceApi } from "../attendanceApi";

function unwrapList(res) {
  return res?.data?.data ?? res?.data ?? res ?? [];
}

function StatusBadge({ status }) {
  const s = String(status || "").toUpperCase();
  const cls =
    s === "APPROVED"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : s === "REJECTED"
        ? "border-red-200 bg-red-50 text-red-700"
        : "border-amber-200 bg-amber-50 text-amber-700";

  return (
    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${cls}`}>
      {s || "PENDING"}
    </span>
  );
}

export default function UnlockApprovalsPage() {
  const [tab, setTab] = useState("pending");
  const [pending, setPending] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [remarksById, setRemarksById] = useState({});
  const [processingId, setProcessingId] = useState(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [pendingRes, historyRes] = await Promise.all([
        attendanceApi.getPendingUnlockRequests(),
        attendanceApi.getUnlockAuditTrail(),
      ]);
      setPending(Array.isArray(unwrapList(pendingRes)) ? unwrapList(pendingRes) : []);
      setHistory(Array.isArray(unwrapList(historyRes)) ? unwrapList(historyRes) : []);
    } catch (err) {
      setError(err?.message || "Unable to load unlock approval requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDecision = async (id, decision) => {
    try {
      setProcessingId(id);
      setError("");
      setActionMsg("");
      const remarks = remarksById[id] || "";
      const res =
        decision === "APPROVED"
          ? await attendanceApi.approveUnlockRequest(id, remarks)
          : await attendanceApi.rejectUnlockRequest(id, remarks);
      setActionMsg(res?.message || `Request ${decision.toLowerCase()} successfully.`);
      await loadData();
    } catch (err) {
      setError(err?.message || "Unable to process decision.");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-5 pb-10">
      <section className="rounded-3xl bg-gradient-to-r from-[#0f2942] via-[#1a4cb0] to-[#2575fc] p-5 text-white shadow-xl sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/20 bg-white/10 text-xl sm:h-14 sm:w-14 sm:text-2xl">
              <FaLockOpen />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight sm:text-3xl">
                Unlock Approvals
              </h1>
              <p className="mt-1 text-xs text-blue-100/90 sm:text-sm">
                Approve locked team members who missed End Work and review the approval audit trail.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadData}
            className="h-10 self-start rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/20 sm:self-auto"
          >
            Refresh
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs sm:inline-grid sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setTab("pending")}
          className={`flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition sm:text-sm ${
            tab === "pending"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <FaUserLock />
          Pending ({pending.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition sm:text-sm ${
            tab === "history"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <FaHistory />
          Audit Trail ({history.length})
        </button>
      </div>

      {actionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {actionMsg}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {error}
        </div>
      )}

      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Loading unlock requests...
          </div>
        ) : tab === "pending" ? (
          pending.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No pending unlock approval requests.
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="space-y-3 md:hidden">
                {pending.map((item) => (
                  <div
                    key={item.id}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-800">{item.userName}</div>
                        <div className="text-xs font-semibold text-indigo-600">
                          {item.userMobile}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.userRole} {item.userState ? `• ${item.userState}` : ""}
                        </div>
                      </div>
                      <span className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600">
                        Missed: {item.missedDate}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600">
                      <strong>Reason:</strong> {item.requestReason || "-"}
                    </div>

                    <input
                      type="text"
                      value={remarksById[item.id] || ""}
                      onChange={(e) =>
                        setRemarksById((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Approval remarks (optional)"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-indigo-500"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleDecision(item.id, "APPROVED")}
                        className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white"
                      >
                        <FaCheck /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleDecision(item.id, "REJECTED")}
                        className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-red-600 text-xs font-bold text-white"
                      >
                        <FaTimes /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[960px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-extrabold uppercase text-slate-500">
                      <th className="p-4">Employee</th>
                      <th className="p-4">Role &amp; State</th>
                      <th className="p-4">Missed Date</th>
                      <th className="p-4">Reason</th>
                      <th className="p-4">Assigned Approver</th>
                      <th className="p-4">Remarks &amp; Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {pending.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="p-4">
                          <div className="font-bold text-slate-800">{item.userName}</div>
                          <div className="text-xs font-semibold text-indigo-600">{item.userMobile}</div>
                        </td>
                        <td className="p-4">
                          <div className="font-semibold text-slate-700">{item.userRole}</div>
                          {item.userState && (
                            <div className="text-xs text-slate-400">{item.userState}</div>
                          )}
                        </td>
                        <td className="p-4 font-semibold text-rose-600">{item.missedDate}</td>
                        <td className="p-4 text-slate-600">{item.requestReason || "-"}</td>
                        <td className="p-4 text-slate-700">
                          {item.approverName || "Admin"}
                          {item.approverRole ? ` (${item.approverRole})` : ""}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={remarksById[item.id] || ""}
                              onChange={(e) =>
                                setRemarksById((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              placeholder="Approval remarks (optional)"
                              className="h-9 rounded-lg border border-slate-200 px-3 text-xs outline-none focus:border-indigo-500"
                            />
                            <button
                              type="button"
                              disabled={processingId === item.id}
                              onClick={() => handleDecision(item.id, "APPROVED")}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                            >
                              <FaCheck />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={processingId === item.id}
                              onClick={() => handleDecision(item.id, "REJECTED")}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-60"
                            >
                              <FaTimes />
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : history.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No unlock approval history yet.
          </div>
        ) : (
          <>
            {/* Mobile history cards */}
            <div className="space-y-3 md:hidden">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-800">{item.userName}</div>
                      <div className="text-slate-500">
                        {item.userMobile} • {item.userRole}
                      </div>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="text-slate-600">
                    <strong>Missed Date:</strong> {item.missedDate}
                  </div>
                  <div className="text-slate-600">
                    <strong>Decided By:</strong>{" "}
                    {item.approvedByName
                      ? `${item.approvedByName} (${item.approvedByRole || ""})`
                      : `Pending (${item.approverName || "Admin"})`}
                  </div>
                  {item.approvedAt && (
                    <div className="text-slate-500">
                      <strong>At:</strong> {new Date(item.approvedAt).toLocaleString()}
                    </div>
                  )}
                  <div className="text-slate-500">
                    <strong>Remarks:</strong> {item.approvalRemarks || item.requestReason || "-"}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop history table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1000px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-extrabold uppercase text-slate-500">
                    <th className="p-4">Employee</th>
                    <th className="p-4">Missed Date</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Approved / Decided By</th>
                    <th className="p-4">Decision Time</th>
                    <th className="p-4">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {history.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="p-4">
                        <div className="font-bold text-slate-800">{item.userName}</div>
                        <div className="text-xs text-slate-500">
                          {item.userMobile} • {item.userRole}
                        </div>
                      </td>
                      <td className="p-4 font-semibold text-slate-700">{item.missedDate}</td>
                      <td className="p-4">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="p-4 text-slate-700">
                        {item.approvedByName ? (
                          <>
                            <span className="font-semibold">{item.approvedByName}</span>
                            {item.approvedByRole && (
                              <span className="ml-1 text-xs text-slate-400">
                                ({item.approvedByRole})
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Pending ({item.approverName || "Admin"})
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-xs text-slate-600">
                        {item.approvedAt
                          ? new Date(item.approvedAt).toLocaleString()
                          : `Requested ${new Date(item.createdAt).toLocaleString()}`}
                      </td>
                      <td className="p-4 text-xs text-slate-600">
                        {item.approvalRemarks || item.requestReason || "-"}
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
