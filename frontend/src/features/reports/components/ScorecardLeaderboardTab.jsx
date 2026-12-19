import { useState } from "react";
import { Award, AlertTriangle, CheckCircle2, Edit3, Target, Trophy, X } from "lucide-react";
import { toast } from "react-toastify";
import { reportsApi } from "../reportsApi.js";
import { formatCompactInr } from "../reportUtils.jsx";

function BadgePill({ label }) {
  const styles =
    label === "Top Closer"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : label === "Rising Hustler"
        ? "border-blue-200 bg-blue-50 text-blue-700"
        : "border-emerald-200 bg-emerald-50 text-emerald-700";

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${styles}`}>
      <Award className="h-3 w-3" />
      {label}
    </span>
  );
}

function ScoreBar({ value, max, color = "bg-blue-600" }) {
  const pct = Math.max(0, Math.min(100, Math.round((Number(value || 0) / Math.max(1, max)) * 100)));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function ScorecardLeaderboardTab({
  data,
  month,
  onMonthChange,
  onRefresh,
  loading,
}) {
  const rows = data?.scorecardRows || [];
  const summary = data?.summary || {};
  const activeMonth = data?.month || month;

  const [editingRow, setEditingRow] = useState(null);
  const [targetForm, setTargetForm] = useState({
    targetLeads: 15,
    targetPartnerRouted: 5,
    targetVolume: 5000000,
  });
  const [savingTarget, setSavingTarget] = useState(false);

  const openTargetEditor = (row) => {
    setEditingRow(row);
    setTargetForm({
      targetLeads: Number(row.targetLeads || 15),
      targetPartnerRouted: Number(row.targetPartnerRouted || 5),
      targetVolume: Number(row.targetVolume || 5000000),
    });
  };

  const handleSaveTarget = async (e) => {
    e.preventDefault();
    if (!editingRow) return;
    try {
      setSavingTarget(true);
      await reportsApi.saveMonthlyTarget({
        userId: editingRow.userId,
        month: activeMonth,
        targetLeads: Number(targetForm.targetLeads),
        targetPartnerRouted: Number(targetForm.targetPartnerRouted),
        targetVolume: Number(targetForm.targetVolume),
      });
      toast.success(`Updated monthly target for ${editingRow.name}`);
      setEditingRow(null);
      onRefresh?.();
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          "Unable to save monthly target.",
      );
    } finally {
      setSavingTarget(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cohort Summary + Month Picker */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Trophy className="h-4 w-4 text-amber-500" />
              RM Scorecard &amp; Leaderboard ({activeMonth})
            </h2>
            <p className="text-xs text-slate-500">
              Weighted score: 30% Effort (Attendance, Leads, Visits) • 35% File Quality (Selfie, Docs, Clean BM Files) • 35% Partner Conversion.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600">Month:</label>
            <input
              type="month"
              value={month}
              onChange={(e) => onMonthChange?.(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">Team Avg Score</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {summary.avgScore ?? 0}/100
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">Top Performer</div>
            <div className="mt-1 truncate text-sm font-bold text-emerald-700">
              {summary.topPerformer?.name || "—"}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {summary.topPerformer ? `${summary.topPerformer.totalScore}/100 • ${summary.topPerformer.sentToPartnerCount} routed` : "No data"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">Leads vs Target</div>
            <div className="mt-1 text-lg font-bold text-blue-700 tabular-nums">
              {summary.totalAchievedLeads ?? 0} / {summary.totalTargetLeads ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">Routed vs Target</div>
            <div className="mt-1 text-lg font-bold text-indigo-700 tabular-nums">
              {summary.totalAchievedRouted ?? 0} / {summary.totalTargetRouted ?? 0}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {formatCompactInr(summary.totalRoutedVolume)}
            </div>
          </div>
          <div className="col-span-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:col-span-1">
            <div className="text-[11px] font-medium text-slate-500">Governance Alerts</div>
            <div className={`mt-1 text-xl font-bold tabular-nums ${(summary.flaggedCount || 0) > 0 ? "text-amber-700" : "text-emerald-700"}`}>
              {summary.flaggedCount ?? 0}
            </div>
            <div className="text-[11px] text-slate-500">Flagged users</div>
          </div>
        </div>
      </section>

      {/* Leaderboard List / Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* Mobile Cards */}
        <div className="divide-y divide-slate-100 md:hidden">
          {!loading && rows.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-400">
              No active team members found for selected filters.
            </div>
          )}
          {rows.map((row) => (
            <div key={`score-m-${row.userId}`} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white tabular-nums">
                      #{row.rank}
                    </span>
                    <span className="truncate font-bold text-slate-900">{row.name}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {row.managerName !== "—" ? `Mgr: ${row.managerName} • ` : ""}{row.attendanceDays}d attendance
                  </p>
                </div>

                <div className="text-right">
                  <span className="inline-flex rounded-lg bg-blue-50 px-2.5 py-1 text-sm font-extrabold text-blue-700 tabular-nums">
                    {row.totalScore}/100
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-500">Effort ({row.effortScore}/30)</div>
                  <ScoreBar value={row.effortScore} max={30} color="bg-sky-600" />
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Quality ({row.qualityScore}/35)</div>
                  <ScoreBar value={row.qualityScore} max={35} color="bg-indigo-600" />
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Conv ({row.conversionScore}/35)</div>
                  <ScoreBar value={row.conversionScore} max={35} color="bg-emerald-600" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div>
                  <span className="text-slate-500">Leads: </span>
                  <strong className="text-slate-900">{row.leadsCreated}/{row.targetLeads}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Routed: </span>
                  <strong className="text-emerald-700">{row.sentToPartnerCount}/{row.targetPartnerRouted}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Visits: </span>
                  <strong className="text-slate-900">{row.visitsLogged}</strong>
                </div>
              </div>

              {(row.badges?.length > 0 || row.alerts?.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {row.badges?.map((b) => (
                    <BadgePill key={b} label={b} />
                  ))}
                  {row.alerts?.map((a) => (
                    <span
                      key={a}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                    >
                      <AlertTriangle className="h-3 w-3" /> {a}
                    </span>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => openTargetEditor(row)}
                className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Target className="h-3.5 w-3.5 text-blue-600" />
                Set Monthly Target
              </button>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">RM / User</th>
                <th className="px-4 py-3 text-right">Attend.</th>
                <th className="px-4 py-3 text-right">Leads / Tgt</th>
                <th className="px-4 py-3 text-right">Visits / Photo%</th>
                <th className="px-4 py-3 text-right">Partner / Tgt</th>
                <th className="px-4 py-3 text-right">Routed Vol.</th>
                <th className="px-4 py-3">E / Q / C Breakdown</th>
                <th className="px-4 py-3 text-right">Score</th>
                <th className="px-4 py-3">Recognition &amp; Alerts</th>
                <th className="px-4 py-3 text-right">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {!loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-sm text-slate-400">
                    No active team members found for selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.userId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 font-bold tabular-nums text-slate-900">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                          row.rank === 1
                            ? "bg-amber-100 text-amber-800"
                            : row.rank === 2
                              ? "bg-slate-200 text-slate-800"
                              : row.rank === 3
                                ? "bg-orange-100 text-orange-800"
                                : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        #{row.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">{row.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {row.managerName !== "—" ? `Mgr: ${row.managerName}` : row.mobile}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold tabular-nums">
                      {row.attendanceDays}d
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      <div className="font-bold text-slate-900">
                        {row.leadsCreated} / {row.targetLeads}
                      </div>
                      <div className="text-[10px] text-slate-500">{row.leadsAchievementPct}%</div>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      <div className="font-semibold text-slate-900">{row.visitsLogged} visits</div>
                      <div className="text-[10px] text-slate-500">{row.photoCompliancePct}% live photo</div>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      <div className="font-bold text-emerald-700">
                        {row.sentToPartnerCount} / {row.targetPartnerRouted}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {row.routedAchievementPct}%
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-900">
                      {formatCompactInr(row.routedVolume)}
                    </td>
                    <td className="px-4 py-3.5 min-w-[140px]">
                      <div className="space-y-1 text-[10px] tabular-nums">
                        <div className="flex justify-between text-slate-500">
                          <span>Effort {row.effortScore}/30</span>
                          <span>Qual {row.qualityScore}/35</span>
                          <span>Conv {row.conversionScore}/35</span>
                        </div>
                        <ScoreBar value={row.totalScore} max={100} color="bg-blue-600" />
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span
                        className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-extrabold tabular-nums ${
                          row.totalScore >= 75
                            ? "bg-emerald-50 text-emerald-700"
                            : row.totalScore >= 45
                              ? "bg-blue-50 text-blue-700"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {row.totalScore}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 max-w-[230px]">
                      <div className="flex flex-wrap gap-1">
                        {row.badges?.map((b) => (
                          <BadgePill key={b} label={b} />
                        ))}
                        {row.alerts?.map((a) => (
                          <span
                            key={a}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                            title={a}
                          >
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[170px]">{a}</span>
                          </span>
                        ))}
                        {(!row.badges?.length && !row.alerts?.length) && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <CheckCircle2 className="h-3 w-3 text-emerald-500" /> On track
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openTargetEditor(row)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Set Monthly Target Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveTarget}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Set Monthly Target ({activeMonth})
                </h3>
                <p className="text-xs text-slate-500">
                  {editingRow.name} • {editingRow.mobile}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Monthly Leads Target (Count)
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  value={targetForm.targetLeads}
                  onChange={(e) =>
                    setTargetForm((p) => ({ ...p, targetLeads: e.target.value }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  BM Approved / Partner Routed Target (Count)
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={targetForm.targetPartnerRouted}
                  onChange={(e) =>
                    setTargetForm((p) => ({
                      ...p,
                      targetPartnerRouted: e.target.value,
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Monthly Routed Volume Target (INR)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  required
                  value={targetForm.targetVolume}
                  onChange={(e) =>
                    setTargetForm((p) => ({ ...p, targetVolume: e.target.value }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTarget}
                className="h-9 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingTarget ? "Saving..." : "Save Target"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
