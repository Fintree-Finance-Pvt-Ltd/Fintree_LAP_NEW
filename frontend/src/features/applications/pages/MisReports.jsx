import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Briefcase,
  Building2,
  Calendar,
  Clock,
  Download,
  FileCheck2,
  Filter,
  Lock,
  MapPin,
  Network,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import { reportsApi } from "../../reports/reportsApi.js";
import { formatCompactInr, formatDateInput, unwrapApiData } from "../../reports/reportUtils.jsx";
import {
  BmPartnerTab,
  LocksUnlocksTab,
  RmCasesTab,
  UserWorkTab,
} from "../../reports/components/PrimaryReportTabs.jsx";
import {
  AgingSlaTab,
  ClaimsLeavesTab,
  FieldVisitsTab,
  HubSpokeTab,
  TeamAccessTab,
} from "../../reports/components/ExtendedReportTabs.jsx";
import { ScorecardLeaderboardTab } from "../../reports/components/ScorecardLeaderboardTab.jsx";

const REPORT_TABS = [
  { id: "rm_cases", label: "RM Cases & Logins", icon: Briefcase },
  { id: "scorecard", label: "Scorecard & Leaderboard", icon: Trophy },
  { id: "user_work", label: "User Work & Attendance", icon: Users },
  { id: "locks_unlocks", label: "Account Locks & Unlocks", icon: Lock },
  { id: "bm_partner", label: "BM & Partner Routing", icon: Building2 },
  { id: "hub_spoke", label: "Hub & Spoke MIS", icon: Network },
  { id: "field_visits", label: "Field Visits & Readiness", icon: MapPin },
  { id: "aging_sla", label: "Aging, SLA & Bottlenecks", icon: Clock },
  { id: "claims_leaves", label: "Claims & Leaves", icon: Receipt },
  { id: "team_access", label: "Team Scorecard & Access", icon: ShieldCheck },
];

export default function MISReports() {
  const navigate = useNavigate();

  const today = useMemo(() => new Date(), []);
  const defaultFrom = useMemo(
    () => formatDateInput(new Date(today.getFullYear(), today.getMonth(), 1)),
    [today],
  );
  const defaultTo = useMemo(() => formatDateInput(today), [today]);

  const [activeTab, setActiveTab] = useState("rm_cases");
  const [page, setPage] = useState(1);

  const [datePreset, setDatePreset] = useState("mtd");
  const [fromDate, setFromDate] = useState(defaultFrom);
  const [toDate, setToDate] = useState(defaultTo);
  const [selectedHub, setSelectedHub] = useState("");
  const [selectedSpoke, setSelectedSpoke] = useState("");
  const [selectedUser, setSelectedUser] = useState("");
  const [selectedProduct, setSelectedProduct] = useState("");
  const [searchText, setSearchText] = useState("");

  const [caseStatusFilter, setCaseStatusFilter] = useState("ALL");
  const [lockStatusFilter, setLockStatusFilter] = useState("ALL");
  const [scorecardMonth, setScorecardMonth] = useState(() =>
    defaultTo.slice(0, 7),
  );

  const [appliedFilters, setAppliedFilters] = useState({
    fromDate: defaultFrom,
    toDate: defaultTo,
    hubId: "",
    spokeId: "",
    userId: "",
    productId: "",
    search: "",
  });

  const [summaryData, setSummaryData] = useState({
    filterOptions: { hubs: [], spokes: [], users: [], products: [], partners: [] },
    summary: {},
  });
  const [tabData, setTabData] = useState({});
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [tabLoading, setTabLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const tabReqSeq = useRef(0);

  const cleanParams = useCallback((obj) => {
    return Object.fromEntries(
      Object.entries(obj).filter(
        ([, v]) => v !== "" && v !== undefined && v !== null,
      ),
    );
  }, []);

  const fetchSummary = useCallback(
    async (filters) => {
      try {
        setSummaryLoading(true);
        setError("");
        const res = await reportsApi.getSummary(cleanParams(filters));
        setSummaryData(unwrapApiData(res));
      } catch (err) {
        console.error("Failed to fetch report summary:", err);
        setError(
          err?.response?.data?.message ||
            err?.message ||
            "Unable to load MIS summary.",
        );
      } finally {
        setSummaryLoading(false);
      }
    },
    [cleanParams],
  );

  const fetchActiveTab = useCallback(
    async (tabId, filters, currentPage, statusFilter, lockStatus, month) => {
      const reqId = ++tabReqSeq.current;
      try {
        setTabLoading(true);
        setError("");
        const res = await reportsApi.getTabReport(
          tabId,
          cleanParams({
            ...filters,
            page: currentPage,
            limit: 25,
            statusFilter: tabId === "rm_cases" ? statusFilter : undefined,
            lockStatus: tabId === "locks_unlocks" ? lockStatus : undefined,
            month: tabId === "scorecard" ? month : undefined,
          }),
        );
        if (reqId === tabReqSeq.current) {
          setTabData(unwrapApiData(res));
        }
      } catch (err) {
        if (reqId === tabReqSeq.current) {
          console.error(`Failed to load tab ${tabId}:`, err);
          setError(
            err?.response?.data?.message ||
              err?.message ||
              "Unable to load report data.",
          );
        }
      } finally {
        if (reqId === tabReqSeq.current) {
          setTabLoading(false);
        }
      }
    },
    [cleanParams],
  );

  useEffect(() => {
    fetchSummary(appliedFilters);
  }, [appliedFilters, fetchSummary]);

  useEffect(() => {
    fetchActiveTab(
      activeTab,
      appliedFilters,
      page,
      caseStatusFilter,
      lockStatusFilter,
      scorecardMonth,
    );
  }, [
    activeTab,
    appliedFilters,
    page,
    caseStatusFilter,
    lockStatusFilter,
    scorecardMonth,
    fetchActiveTab,
  ]);

  const filterOptions = summaryData.filterOptions || {};
  const availableSpokes = useMemo(() => {
    const allSpokes = filterOptions.spokes || [];
    if (!selectedHub) return allSpokes;
    return allSpokes.filter((s) => String(s.hubId) === String(selectedHub));
  }, [filterOptions.spokes, selectedHub]);

  const handleDatePreset = (preset) => {
    setDatePreset(preset);
    const now = new Date();
    let nextFrom = "";
    let nextTo = formatDateInput(now);

    if (preset === "today") {
      nextFrom = formatDateInput(now);
    } else if (preset === "7d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      nextFrom = formatDateInput(start);
    } else if (preset === "mtd") {
      nextFrom = formatDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
    } else if (preset === "all") {
      nextFrom = "";
      nextTo = "";
    }

    setFromDate(nextFrom);
    setToDate(nextTo);
    setPage(1);
    setAppliedFilters((prev) => ({
      ...prev,
      fromDate: nextFrom,
      toDate: nextTo,
    }));
  };

  const handleApplyFilters = (e) => {
    if (e) e.preventDefault();
    setPage(1);
    setAppliedFilters({
      fromDate,
      toDate,
      hubId: selectedHub,
      spokeId: selectedSpoke,
      userId: selectedUser,
      productId: selectedProduct,
      search: searchText.trim(),
    });
  };

  const handleReset = () => {
    setDatePreset("mtd");
    setFromDate(defaultFrom);
    setToDate(defaultTo);
    setSelectedHub("");
    setSelectedSpoke("");
    setSelectedUser("");
    setSelectedProduct("");
    setSearchText("");
    setCaseStatusFilter("ALL");
    setLockStatusFilter("ALL");
    setPage(1);
    setAppliedFilters({
      fromDate: defaultFrom,
      toDate: defaultTo,
      hubId: "",
      spokeId: "",
      userId: "",
      productId: "",
      search: "",
    });
  };

  const handleTabSwitch = (nextTab) => {
    if (nextTab === activeTab) return;
    setTabData({});
    setPage(1);
    setActiveTab(nextTab);
  };

  const handleRefresh = () => {
    fetchSummary(appliedFilters);
    fetchActiveTab(
      activeTab,
      appliedFilters,
      page,
      caseStatusFilter,
      lockStatusFilter,
      scorecardMonth,
    );
  };

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const res = await reportsApi.exportCsv(
        activeTab,
        cleanParams({
          ...appliedFilters,
          statusFilter: activeTab === "rm_cases" ? caseStatusFilter : undefined,
          lockStatus: activeTab === "locks_unlocks" ? lockStatusFilter : undefined,
          month: activeTab === "scorecard" ? scorecardMonth : undefined,
        }),
      );
      const blob = new Blob([res.data], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `fintree-${activeTab}-${appliedFilters.fromDate || "all"}-to-${appliedFilters.toDate || "today"}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("CSV export failed:", err);
      setError("Failed to download CSV export.");
    } finally {
      setExporting(false);
    }
  };

  const summary = summaryData.summary || {};

  return (
    <div className="min-h-screen bg-[#f8fafc] px-3 py-4 text-slate-900 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* Clean Header */}
        <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-600">
              <FileCheck2 className="h-4 w-4" />
              Management MIS Center
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              MIS & Operational Reports
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Lazy-loaded, SQL-aggregated management reports across RM logins, attendance, locks, visits, SLA aging, claims, and team hierarchy.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={summaryLoading || tabLoading}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${summaryLoading || tabLoading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? "Exporting..." : "Download Full CSV"}
            </button>
          </div>
        </header>

        {/* Filter Bar */}
        <form
          onSubmit={handleApplyFilters}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Calendar className="h-3.5 w-3.5" />
                Range:
              </span>
              {[
                { id: "today", label: "Today" },
                { id: "7d", label: "Last 7 days" },
                { id: "mtd", label: "Month to date" },
                { id: "all", label: "All time" },
              ].map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleDatePreset(preset.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    datePreset === preset.id
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setDatePreset("custom");
                  setFromDate(e.target.value);
                }}
                aria-label="From date"
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => {
                  setDatePreset("custom");
                  setToDate(e.target.value);
                }}
                aria-label="To date"
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <select
              value={selectedHub}
              onChange={(e) => {
                setSelectedHub(e.target.value);
                setSelectedSpoke("");
              }}
              aria-label="Filter by Hub"
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="">All Hubs</option>
              {(filterOptions.hubs || []).map((hub) => (
                <option key={hub.id} value={String(hub.id)}>
                  {hub.name}
                </option>
              ))}
            </select>

            <select
              value={selectedSpoke}
              onChange={(e) => setSelectedSpoke(e.target.value)}
              aria-label="Filter by Spoke"
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="">All Spokes</option>
              {availableSpokes.map((spoke) => (
                <option key={spoke.id} value={String(spoke.id)}>
                  {spoke.name}
                </option>
              ))}
            </select>

            <select
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
              aria-label="Filter by RM or User"
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="">All Users / RMs</option>
              {(filterOptions.users || []).map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name} {u.roles?.length ? `(${u.roles[0]})` : ""}
                </option>
              ))}
            </select>

            <select
              value={selectedProduct}
              onChange={(e) => setSelectedProduct(e.target.value)}
              aria-label="Filter by Product"
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="">All Products</option>
              {(filterOptions.products || []).map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>

            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search lead, applicant, user..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <Filter className="h-3.5 w-3.5" />
              Apply Filters
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {/* Executive KPI Summary Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Cases / Logins
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {summary.totalCases ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {summary.loginsCases ?? 0} non-draft logins
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Pending BM Review
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-blue-600">
              {summary.submittedToBmCases ?? 0}
            </p>
            <p className="mt-1 text-xs text-amber-600 tabular-nums">
              {summary.bmQueryCases ?? 0} in BM query
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Sent to Partner
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-600">
              {summary.sentToPartnerCases ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {formatCompactInr(summary.sentToPartnerAmount)} · {summary.conversionRatePct ?? 0}% conv
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Stale Leads (&gt;48h)
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-amber-600">
              {summary.staleCases ?? 0}
            </p>
            <p className="mt-1 text-xs text-rose-600 tabular-nums">
              {summary.rejectedCases ?? 0} BM rejected
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Portal Attendance
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {summary.activeOnlineToday ?? 0}
              <span className="ml-1 text-xs font-medium text-emerald-600">live today</span>
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {summary.totalSessions ?? 0} sessions · {summary.autoEndedSessions ?? 0} auto-ended
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Locks & Claims
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-rose-600">
              {summary.currentlyLockedUsers ?? 0}
              <span className="ml-1 text-xs font-medium text-slate-500">locked</span>
            </p>
            <p className="mt-1 text-xs text-amber-600 tabular-nums">
              {summary.pendingUnlockRequests ?? 0} unlocks · {summary.pendingClaimsCount ?? 0} claims
            </p>
          </div>
        </section>

        {/* 9 Management Report Tabs */}
        <nav
          aria-label="Management report categories"
          className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-xs"
        >
          {REPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabSwitch(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                  isActive
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        {tabLoading && (
          <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-700">
            Loading report data...
          </div>
        )}

        {/* Active Tab Content */}
        {activeTab === "rm_cases" && (
          <RmCasesTab
            data={tabData}
            caseStatusFilter={caseStatusFilter}
            onCaseStatusChange={(next) => {
              setPage(1);
              setCaseStatusFilter(next);
            }}
            onPageChange={setPage}
            loading={tabLoading}
            navigate={navigate}
          />
        )}

        {activeTab === "user_work" && (
          <UserWorkTab
            data={tabData}
            onPageChange={setPage}
            loading={tabLoading}
          />
        )}

        {activeTab === "locks_unlocks" && (
          <LocksUnlocksTab
            data={tabData}
            lockStatusFilter={lockStatusFilter}
            onLockStatusChange={(next) => {
              setPage(1);
              setLockStatusFilter(next);
            }}
            onPageChange={setPage}
            loading={tabLoading}
          />
        )}

        {activeTab === "bm_partner" && (
          <BmPartnerTab
            data={tabData}
            onPageChange={setPage}
            loading={tabLoading}
            navigate={navigate}
          />
        )}

        {activeTab === "hub_spoke" && <HubSpokeTab data={tabData} />}

        {activeTab === "field_visits" && (
          <FieldVisitsTab
            data={tabData}
            onPageChange={setPage}
            loading={tabLoading}
            navigate={navigate}
          />
        )}

        {activeTab === "aging_sla" && (
          <AgingSlaTab
            data={tabData}
            onPageChange={setPage}
            loading={tabLoading}
            navigate={navigate}
          />
        )}

        {activeTab === "claims_leaves" && (
          <ClaimsLeavesTab
            data={tabData}
            onPageChange={setPage}
            loading={tabLoading}
          />
        )}

        {activeTab === "team_access" && (
          <TeamAccessTab
            data={tabData}
            onPageChange={setPage}
            loading={tabLoading}
          />
        )}

        {activeTab === "scorecard" && (
          <ScorecardLeaderboardTab
            data={tabData}
            month={scorecardMonth}
            onMonthChange={(nextMonth) => setScorecardMonth(nextMonth)}
            onRefresh={handleRefresh}
            loading={tabLoading}
          />
        )}
      </div>
    </div>
  );
}
