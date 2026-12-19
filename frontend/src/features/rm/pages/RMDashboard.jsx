import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  FaArrowRight,
  FaAward,
  FaBriefcase,
  FaCalendarAlt,
  FaChevronLeft,
  FaChevronRight,
  FaClock,
  FaExclamationTriangle,
  FaFileInvoiceDollar,
  FaPhone,
  FaPlus,
  FaSearch,
  FaUser,
  FaWhatsapp,
} from "react-icons/fa";
import { Link } from "react-router-dom";

import { useAuth } from "../../../hooks/useAuth.js";
import { buildPendingDocsWhatsAppUrl } from "../../../utils/actionUtils.js";
import { rmApi } from "../rmApi.js";
import { displayStage, formatCurrency, statusClass, workflowSteps } from "../rmUtils.js";

// Mapping layout positions perfectly to database JSON keys
const WORKFLOW_KEY_MAP = [
  "leadCreated",
  "leadSubmitted",
  "customerVisit",
  "businessVisit",
  "propertyVisit",
  "geoVerification",
  "documentsUploaded",
  "submittedToBm"
];

export default function RMDashboard() {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [activeCaseId, setActiveCaseId] = useState(null);
  const [actionBucket, setActionBucket] = useState("bmQueries");

  // Core Dashboard Metrics Analytics
  const dashboard = useQuery({ 
    queryKey: ["rm-dashboard"], 
    queryFn: rmApi.dashboard 
  });

  // Table Data Applications Fetching
  const applications = useQuery({
    queryKey: ["rm-dashboard-applications", page, searchTerm],
    queryFn: () => searchTerm 
      ? rmApi.searchApplications(searchTerm)
      : rmApi.applications({ page, limit: 5 }),
  });

  const stats = dashboard.data?.data ?? {};
  const cases = applications.data?.data ?? [];
  
  // Selected Context Case Calculation
  const selectedCase = cases.find(c => c.id === activeCaseId) || cases[0];

  // Live Workflow Endpoint Tracker Hook
  const workflowData = useQuery({
    queryKey: ["rm-workflow-status", selectedCase?.id],
    queryFn: () => rmApi.workflowStatus(selectedCase.id),
    enabled: !!selectedCase?.id,
  });

  const apiWorkflowFlags = workflowData.data?.data ?? {};

  const metrics = [
    { 
      title: "Total Leads", 
      value: stats.totalCases ?? 0, 
      icon: FaBriefcase,
      color: "from-blue-500 to-indigo-600", 
      bgLight: "bg-blue-50" 
    },
    { 
      title: "Working (Draft / Visits)", 
      value: stats.draftCases ?? 0, 
      icon: FaClock,
      color: "from-amber-500 to-orange-600", 
      bgLight: "bg-amber-50" 
    },
    { 
      title: "Pending BM Review", 
      value: stats.pendingCases ?? 0, 
      icon: FaFileInvoiceDollar,
      color: "from-indigo-500 to-blue-600", 
      bgLight: "bg-indigo-50" 
    },
    { 
      title: "Sent to Partner", 
      value: stats.approvedCases ?? 0, 
      icon: FaCalendarAlt,
      color: "from-emerald-500 to-teal-600", 
      bgLight: "bg-emerald-50" 
    },
  ];

  return (
    <div className="space-y-6 antialiased text-slate-800">
      
      {/* Modern Professional Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-gradient-to-r from-white via-slate-50/70 to-blue-50/40 p-6 sm:p-7 shadow-xs">
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200/60 bg-blue-50/90 px-3 py-1 text-xs font-semibold text-blue-700 shadow-2xs">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
              <span>Operational View • {user?.location || "Field Operations"}</span>
            </div>

            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Welcome back, <span className="text-blue-600">{user?.name || "Relationship Manager"}</span>
            </h2>

            <p className="max-w-2xl text-xs sm:text-sm font-normal text-slate-500 leading-relaxed">
              Monitor your pipeline performance, track live corporate application cycles, and clear processing hurdles instantly.
            </p>
          </div>

          <Link 
            to="/create-lead" 
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:shadow transition-all active:scale-95 shrink-0"
          >
            <FaPlus className="text-xs" />
            <span>Create New Lead</span>
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((card) => {
          const Icon = card.icon;
          return (
            <div 
              key={card.title} 
              className="group relative overflow-hidden rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm transition-all duration-200 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{card.title}</span>
                <div className={`rounded-xl p-2.5 text-white bg-gradient-to-br ${card.color} shadow-sm group-hover:scale-110 transition-transform duration-200`}>
                  <Icon size={16} />
                </div>
              </div>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-4xl font-extrabold tracking-tight text-slate-900">
                  {dashboard.isLoading ? (
                    <div className="h-9 w-16 animate-pulse rounded bg-slate-200" />
                  ) : (
                    card.value
                  )}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* My Monthly Target & Scorecard Strip */}
      {stats.myScorecard && (
        <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  My Monthly Scorecard ({stats.myScorecard.month})
                </h3>
                <span className="inline-flex items-center rounded-lg bg-blue-50 px-2.5 py-0.5 text-xs font-extrabold text-blue-700 tabular-nums">
                  {stats.myScorecard.totalScore}/100 Score
                </span>
                {stats.myScorecard.badges?.map((b) => (
                  <span
                    key={b}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800"
                  >
                    <FaAward size={10} /> {b}
                  </span>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Effort {stats.myScorecard.effortScore}/30 • Quality {stats.myScorecard.qualityScore}/35 • Partner Conversion {stats.myScorecard.conversionScore}/35
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums sm:gap-3">
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-[10px] font-semibold text-slate-500">Leads / Target</div>
                <div className="font-bold text-slate-900">
                  {stats.myScorecard.leadsCreated}/{stats.myScorecard.targetLeads}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-[10px] font-semibold text-slate-500">Routed / Target</div>
                <div className="font-bold text-emerald-700">
                  {stats.myScorecard.sentToPartnerCount}/{stats.myScorecard.targetPartnerRouted}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-[10px] font-semibold text-slate-500">Attendance</div>
                <div className="font-bold text-blue-700">
                  {stats.myScorecard.attendanceDays}d
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex justify-between text-xs font-medium text-slate-600 tabular-nums">
                <span>Monthly Leads Progress</span>
                <span>{stats.myScorecard.leadsAchievementPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{ width: `${Math.min(100, stats.myScorecard.leadsAchievementPct || 0)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs font-medium text-slate-600 tabular-nums">
                <span>Partner Routed Progress</span>
                <span>{stats.myScorecard.routedAchievementPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${Math.min(100, stats.myScorecard.routedAchievementPct || 0)}%` }}
                />
              </div>
            </div>
          </div>

          {stats.myScorecard.alerts?.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {stats.myScorecard.alerts.map((alertText) => (
                <span
                  key={alertText}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"
                >
                  <FaExclamationTriangle size={11} /> {alertText}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Today's Action Plan (BM Queries / Follow-ups Due / Almost Ready Leads) */}
      {stats.todayActions && (
        <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Today&apos;s Action Queue
              </h3>
              <p className="text-xs text-slate-500">
                Priority leads requiring your follow-up, missing documents, or BM query fixes right now.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: "bmQueries", label: `BM Queries (${stats.todayActions.bmQueries?.length || 0})` },
                { key: "followUpsDue", label: `Follow-ups Due (${stats.todayActions.followUpsDue?.length || 0})` },
                { key: "almostReadyLeads", label: `In Progress (${stats.todayActions.almostReadyLeads?.length || 0})` },
              ].map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setActionBucket(b.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    actionBucket === b.key
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {(stats.todayActions[actionBucket] || []).length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                All clear in this queue. Great job staying on top of your leads!
              </div>
            ) : (
              (stats.todayActions[actionBucket] || []).map((item) => {
                const waUrl = buildPendingDocsWhatsAppUrl({
                  mobile: item.mobile,
                  customerName: item.customerName,
                  applicationNumber: item.applicationNumber,
                  missingItems: item.missingItems,
                  bmRemarks: actionBucket === "bmQueries" ? item.bmRemarks : "",
                });
                const phoneDigits = String(item.mobile || "").replace(/\D/g, "");
                return (
                  <div
                    key={`action-${actionBucket}-${item.id}`}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-blue-700">
                            {item.applicationNumber}
                          </span>
                          <p className="text-sm font-bold text-slate-900">
                            {item.customerName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {item.productName} • {formatCurrency(item.requestedAmount)}
                          </p>
                        </div>
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${statusClass(item.status)}`}>
                          {item.status}
                        </span>
                      </div>

                      {item.bmRemarks && actionBucket === "bmQueries" && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                          <strong>BM Query:</strong> {item.bmRemarks}
                        </p>
                      )}

                      {item.nextFollowUpDate && actionBucket === "followUpsDue" && (
                        <p className="text-xs font-semibold text-rose-600">
                          Follow-up Date: {item.nextFollowUpDate} {item.isOverdue ? "(Overdue)" : "(Due Today)"}
                        </p>
                      )}

                      {item.missingItems?.length > 0 && (
                        <p className="text-[11px] text-slate-600">
                          Pending: <span className="font-medium">{item.missingItems.join(" • ")}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {phoneDigits.length >= 10 && (
                        <a
                          href={`tel:${phoneDigits}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <FaPhone size={10} className="text-blue-600" /> Call
                        </a>
                      )}
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <FaWhatsapp size={12} /> WhatsApp Docs
                        </a>
                      )}
                      <Link
                        to={`/applications/${item.id}`}
                        className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Open Lead <FaArrowRight size={9} />
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Workflow Progress Tracker */}
      <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Live Application Journey: <span className="text-indigo-600 font-extrabold">{selectedCase?.applicationNumber || "No Selection"}</span>
          </h3>
          {workflowData.isFetching && (
            <span className="text-xs text-blue-500 animate-pulse font-medium">Syncing pipeline...</span>
          )}
        </div>
        <div className="flex items-center justify-between gap-4 overflow-x-auto pb-4 pt-2 scrollbar-none">
          {workflowSteps.map((label, idx) => {
            const currentFlagKey = WORKFLOW_KEY_MAP[idx];
            const isCompleted = !!apiWorkflowFlags[currentFlagKey];
            
            const previousFlagKey = WORKFLOW_KEY_MAP[idx - 1];
            const isPreviousCompleted = idx === 0 || !!apiWorkflowFlags[previousFlagKey];
            const isActive = !isCompleted && isPreviousCompleted;
            
            return (
              <div key={label} className="flex min-w-[140px] flex-1 items-center">
                <div className="flex flex-1 flex-col items-center text-center">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold transition-all duration-300 ${
                    isCompleted 
                      ? "bg-emerald-500 text-white shadow-md shadow-emerald-100"
                      : isActive 
                        ? "bg-blue-600 text-white ring-4 ring-blue-100" 
                        : "bg-slate-100 text-slate-400"
                  }`}>
                    {idx + 1}
                  </div>
                  <span className={`mt-3 whitespace-nowrap text-xs font-bold transition-colors ${
                    isCompleted ? "text-emerald-600" : isActive ? "text-blue-600 font-extrabold" : "text-slate-500"
                  }`}>
                    {displayStage(label)}
                  </span>
                </div>
                {idx < workflowSteps.length - 1 && (
                  <div className="mx-2 mt-[-24px] h-[3px] w-full rounded-full bg-slate-100">
                    <div className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${
                      isCompleted ? "w-full from-emerald-500 to-emerald-500" : isActive ? "w-1/2 from-blue-600 to-slate-100" : "w-0"
                    }`} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Content Layout splits here */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        
        {/* Cases Table Section */}
        <div className="flex flex-col rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm xl:col-span-2">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Cases requiring attention</h3>
              <p className="text-xs text-slate-400 mt-0.5">Click any case row to update context pipeline analytics.</p>
            </div>
            
            {/* Real Search Integration Input */}
            <div className="relative w-full sm:w-64">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                <FaSearch size={13} />
              </span>
              <input
                type="text"
                placeholder="Search by ID or customer..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-xs font-medium text-slate-700 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          {/* Mobile Card View */}
          <div className="space-y-3 md:hidden">
            {applications.isLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />
              ))
            ) : cases.length ? (
              cases.map((item) => {
                const isSelected = selectedCase?.id === item.id;
                return (
                  <div
                    key={`rm-case-m-${item.id}`}
                    onClick={() => setActiveCaseId(item.id)}
                    className={`rounded-xl border p-4 transition-all ${
                      isSelected
                        ? "border-blue-300 bg-blue-50/60"
                        : "border-slate-200 bg-slate-50/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className={`text-xs font-bold ${isSelected ? "text-blue-600" : "text-slate-900"}`}>
                          {item.applicationNumber}
                        </span>
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {item.customerName}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${statusClass(item.status)}`}>
                        {item.status}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600">
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatCurrency(item.requestedAmount)}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
                        {displayStage(item.stage)}
                      </span>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <Link
                        to={`/applications/${item.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Open Case <FaArrowRight size={9} />
                      </Link>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
                No operational cases found matching criteria.
              </div>
            )}
          </div>

          {/* Desktop Table View */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="rounded-l-xl p-4">Case Details</th>
                  <th className="p-4">Applicant</th>
                  <th className="p-4">Amount</th>
                  <th className="p-4">Stage</th>
                  <th className="rounded-r-xl p-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm font-medium text-slate-700">
                {applications.isLoading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={5} className="p-4"><div className="h-5 bg-slate-100 rounded" /></td>
                    </tr>
                  ))
                ) : cases.length ? cases.map((item) => {
                  const isSelected = selectedCase?.id === item.id;
                  return (
                    <tr 
                      key={item.id} 
                      onClick={() => setActiveCaseId(item.id)}
                      className={`cursor-pointer transition-all duration-150 ${
                        isSelected ? "bg-blue-50/60 hover:bg-blue-50" : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td className="p-4">
                        <span className={`font-bold ${isSelected ? "text-blue-600" : "text-slate-900"}`}>
                          {item.applicationNumber}
                        </span>
                      </td>
                      <td className="p-4 text-slate-600 font-normal">{item.customerName}</td>
                      <td className="p-4 font-semibold text-slate-900">{formatCurrency(item.requestedAmount)}</td>
                      <td className="p-4">
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                          {displayStage(item.stage)}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <span className={`inline-flex rounded-md px-2.5 py-1 text-xs font-bold tracking-wide ${statusClass(item.status)}`}>
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td className="p-8 text-center text-sm text-slate-400" colSpan={5}>
                      No operational cases found matching criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-4">
            <span className="text-xs font-medium text-slate-400">Page {page} of pipeline</span>
            <div className="flex gap-2">
              <button 
                onClick={() => setPage(p => Math.max(p - 1, 1))}
                disabled={page === 1}
                className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
              >
                <FaChevronLeft size={10} />
              </button>
              <button 
                onClick={() => setPage(p => p + 1)}
                disabled={cases.length < 5}
                className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
              >
                <FaChevronRight size={10} />
              </button>
            </div>
          </div>
        </div>

        {/* Selected Case Preview Sidebar Card */}
        <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-base font-bold text-slate-900">Context File Summary</h3>
              {selectedCase && (
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                  Live
                </span>
              )}
            </div>
            
            {selectedCase ? (
              <div className="mt-5 space-y-4">
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3.5">
                  <div className="rounded-lg bg-blue-100 p-2 text-blue-600">
                    <FaUser size={14} />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Applicant</p>
                    <p className="text-sm font-bold text-slate-900">{selectedCase.customerName}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-100 p-3">
                    <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Requested</p>
                    <p className="text-base font-extrabold text-slate-900 mt-1">{formatCurrency(selectedCase.requestedAmount)}</p>
                  </div>
                  <div className="rounded-xl border border-slate-100 p-3">
                    <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Status</p>
                    <span className={`inline-block mt-1 text-xs font-bold ${statusClass(selectedCase.status)}`}>
                      {selectedCase.status}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-100 p-4 space-y-2">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-slate-400">File ID:</span>
                    <span className="text-slate-900 font-bold">{selectedCase.applicationNumber}</span>
                  </div>
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-slate-400">Workflow Stage:</span>
                    <span className="text-indigo-600 font-bold">{displayStage(selectedCase.stage)}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-sm text-slate-400">
                Create or click on an operational lead to populate context actions.
              </div>
            )}
          </div>

          {selectedCase && (
            <Link
              to={`/applications/${selectedCase.id}`}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-xs font-bold text-white shadow-sm hover:bg-slate-800 transition-colors"
            >
              Examine Full Workcase File
              <FaArrowRight size={10} />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}