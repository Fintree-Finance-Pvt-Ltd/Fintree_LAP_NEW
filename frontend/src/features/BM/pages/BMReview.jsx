import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FaArrowLeft,
  FaCheck,
  FaCheckDouble,
  FaChevronRight,
  FaExclamationTriangle,
  FaEye,
  FaFileAlt,
  FaHandshake,
  FaMapMarkerAlt,
  FaRegCommentDots,
  FaSave,
  FaSearch,
  FaSyncAlt,
  FaTimes,
  FaTimesCircle,
} from "react-icons/fa";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

import { apiClient } from "../../../services/apiClient.js";
import VoiceNoteButton from "../../../components/common/VoiceNoteButton.jsx";
import { bmApi } from "../bmApi.js";

const QUEUE_TABS = [
  { key: "BM_PENDING", label: "Pending BM Review" },
  { key: "BM_APPROVED", label: "Approved & Sent to Partner" },
  { key: "BM_QUERY", label: "Returned to RM (Query)" },
  { key: "BM_REJECTED", label: "Rejected" },
  { key: "ALL", label: "All Leads" },
];

const DEFAULT_STAGES = [
  { key: "LEAD", label: "Lead Created", status: "completed" },
  { key: "VISITS_DOCS", label: "Visits & Documents", status: "completed" },
  { key: "BM_REVIEW", label: "BM Review", status: "current" },
  { key: "PARTNER_DISPATCH", label: "Send to Partner", status: "pending" },
];

const DEFAULT_CHECKLIST = [
  { id: 1, code: "APPLICANT_REVIEWED", title: "Applicant details reviewed", checked: false },
  { id: 2, code: "KYC_REVIEWED", title: "KYC verification & documents reviewed", checked: false },
  { id: 3, code: "BUREAU_REVIEWED", title: "Bureau score and status reviewed", checked: false },
  { id: 4, code: "PROPERTY_REVIEWED", title: "Property and visit observations reviewed", checked: false },
  { id: 5, code: "FINANCIAL_REVIEWED", title: "Income, FOIR and eligibility reviewed", checked: false },
  { id: 6, code: "BANKING_REVIEWED", title: "Banking information reviewed", checked: false },
  { id: 7, code: "RM_RECOMMENDATION_REVIEWED", title: "RM recommendation reviewed", checked: false },
  { id: 8, code: "NO_MAJOR_NEGATIVE", title: "No unresolved major negative finding", checked: false },
];

const formatCurrency = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
};

const getErrorMessage = (error, fallback = "Something went wrong.") => {
  const msg =
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message;
  if (Array.isArray(msg)) return msg.join(", ");
  return msg || fallback;
};

const resolveUploadUrl = (fileUrl) => {
  if (!fileUrl) return "";
  if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
  const base = String(apiClient?.defaults?.baseURL || "").replace(/\/api\/?$/, "");
  return `${base}${fileUrl.startsWith("/") ? "" : "/"}${fileUrl}`;
};

const StatusPill = ({ status }) => {
  const s = String(status || "").toUpperCase();
  const styles =
    s === "BM_APPROVED"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : s === "BM_QUERY"
      ? "border-amber-200 bg-amber-50 text-amber-700"
      : s === "BM_REJECTED" || s === "REJECTED"
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : "border-blue-200 bg-blue-50 text-blue-700";

  const label =
    s === "BM_APPROVED"
      ? "Sent to Partner"
      : s === "BM_QUERY"
      ? "Query to RM"
      : s === "BM_REJECTED"
      ? "Rejected"
      : s === "BM_PENDING"
      ? "BM Pending"
      : s || "Pending";

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${styles}`}>
      {label}
    </span>
  );
};

const DetailField = ({ label, value }) => (
  <div className="min-w-0">
    <p className="text-[11px] font-medium text-slate-400">{label}</p>
    <p className="mt-0.5 break-words text-sm font-semibold text-slate-800">
      {value === null || value === undefined || value === "" ? "—" : String(value)}
    </p>
  </div>
);

export default function BMReview() {
  const navigate = useNavigate();
  const { applicationId } = useParams();
  const isQueuePage = !applicationId;

  const [queueStatus, setQueueStatus] = useState("BM_PENDING");
  const [applications, setApplications] = useState([]);
  const [search, setSearch] = useState("");
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState("");

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  const [application, setApplication] = useState(null);
  const [applicant, setApplicant] = useState({});
  const [kycSummary, setKycSummary] = useState({});
  const [bureauSummary, setBureauSummary] = useState({});
  const [addressSummary, setAddressSummary] = useState({});
  const [propertySummary, setPropertySummary] = useState({});
  const [financialSummary, setFinancialSummary] = useState({});
  const [bankSummary, setBankSummary] = useState({});
  const [rmRecommendation, setRmRecommendation] = useState({});
  const [partnerRouting, setPartnerRouting] = useState({});
  const [verificationMedia, setVerificationMedia] = useState({});
  const [activePartners, setActivePartners] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [visits, setVisits] = useState([]);
  const [stages, setStages] = useState(DEFAULT_STAGES);
  const [checklist, setChecklist] = useState(DEFAULT_CHECKLIST);

  const [activeTab, setActiveTab] = useState("overview");
  const [previewDoc, setPreviewDoc] = useState(null);

  const [form, setForm] = useState({
    sourcingQuality: "Good",
    geoDecision: "Within Policy",
    preliminaryEligibility: "Eligible",
    partnerId: "",
    partnerRemarks: "",
    remarks: "",
  });

  const loadQueue = useCallback(
    async (signal) => {
      try {
        setQueueLoading(true);
        setQueueError("");
        const response = await bmApi.getQueue({
          params: { status: queueStatus },
          signal,
        });
        const payload =
          response?.data?.applications ??
          response?.data?.data?.applications ??
          response?.data?.data ??
          response?.data ??
          [];
        setApplications(Array.isArray(payload) ? payload : []);
      } catch (error) {
        if (
          signal?.aborted ||
          error?.isCanceled ||
          error?.name === "CanceledError" ||
          error?.code === "ERR_CANCELED" ||
          error?.message === "canceled"
        ) {
          return;
        }
        setQueueError(getErrorMessage(error, "Unable to load BM review queue."));
      } finally {
        if (!signal?.aborted) setQueueLoading(false);
      }
    },
    [queueStatus],
  );

  const loadReview = useCallback(
    async (signal) => {
      if (!applicationId) return;
      try {
        setDetailLoading(true);
        setDetailError("");
        setFeedback({ type: "", message: "" });
        const response = await bmApi.getByApplicationId(applicationId, { signal });
        const payload = response?.data?.data ?? response?.data ?? {};

        setApplication(payload?.application ?? null);
        setApplicant(payload?.applicant ?? {});
        setKycSummary(payload?.kycSummary ?? {});
        setBureauSummary(payload?.bureauSummary ?? {});
        setAddressSummary(payload?.addressSummary ?? {});
        setPropertySummary(payload?.propertySummary ?? {});
        setFinancialSummary(payload?.financialSummary ?? {});
        setBankSummary(payload?.bankSummary ?? {});
        setRmRecommendation(payload?.rmRecommendation ?? {});
        setPartnerRouting(payload?.partnerRouting ?? {});
        setVerificationMedia(payload?.verificationMedia ?? {});
        setActivePartners(Array.isArray(payload?.activePartners) ? payload.activePartners : []);
        setDocuments(Array.isArray(payload?.documents) ? payload.documents : []);
        setVisits(Array.isArray(payload?.visits) ? payload.visits : []);
        setStages(Array.isArray(payload?.stages) ? payload.stages : DEFAULT_STAGES);
        setChecklist(Array.isArray(payload?.checklist) ? payload.checklist : DEFAULT_CHECKLIST);

        const review = payload?.review ?? {};
        setForm({
          sourcingQuality: review.sourcingQuality || "Good",
          geoDecision: review.geoDecision || "Within Policy",
          preliminaryEligibility: review.preliminaryEligibility || "Eligible",
          partnerId: review.partnerId || (payload?.partnerRouting?.sentToPartnerId ? String(payload.partnerRouting.sentToPartnerId) : ""),
          partnerRemarks: review.partnerRemarks || payload?.partnerRouting?.partnerRemarks || "",
          remarks: review.remarks || payload?.partnerRouting?.bmRemarks || "",
        });
      } catch (error) {
        if (
          signal?.aborted ||
          error?.isCanceled ||
          error?.name === "CanceledError" ||
          error?.code === "ERR_CANCELED" ||
          error?.message === "canceled"
        ) {
          return;
        }
        setDetailError(getErrorMessage(error, "Unable to load case details for BM review."));
      } finally {
        if (!signal?.aborted) setDetailLoading(false);
      }
    },
    [applicationId],
  );

  useEffect(() => {
    const controller = new AbortController();
    if (isQueuePage) {
      loadQueue(controller.signal);
    } else {
      loadReview(controller.signal);
    }
    return () => controller.abort();
  }, [isQueuePage, loadQueue, loadReview]);

  const filteredApplications = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return applications;
    return applications.filter((item) =>
      [
        item.applicationNumber,
        item.customerName,
        item.mobileNumber,
        item.panNumber,
        item.rmName,
        item.productName,
        item.sentToPartnerName,
      ].some((v) => String(v ?? "").toLowerCase().includes(keyword)),
    );
  }, [applications, search]);

  const completedCount = useMemo(
    () => checklist.filter((item) => item.checked).length,
    [checklist],
  );
  const allCompleted = checklist.length > 0 && completedCount === checklist.length;

  const isActionablePending =
    String(application?.status || "").toUpperCase() === "BM_PENDING" ||
    String(application?.status || "").toUpperCase() === "SUBMITTED_TO_BM";
  const isAlreadyApproved =
    String(application?.status || "").toUpperCase() === "BM_APPROVED";

  const toggleChecklist = (id) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    );
  };

  const selectAllChecklist = () => {
    const nextState = !allCompleted;
    setChecklist((prev) => prev.map((item) => ({ ...item, checked: nextState })));
  };

  const buildPayload = () => ({
    sourcingQuality: form.sourcingQuality,
    geoDecision: form.geoDecision,
    preliminaryEligibility: form.preliminaryEligibility,
    partnerId: form.partnerId ? Number(form.partnerId) : undefined,
    partnerRemarks: form.partnerRemarks.trim(),
    remarks: form.remarks.trim(),
    checklist: checklist.map((i) => ({ id: i.id, code: i.code, checked: i.checked })),
  });

  const handleSaveDraft = async () => {
    if (!applicationId) return;
    try {
      setSaving(true);
      setFeedback({ type: "", message: "" });
      const res = await bmApi.saveDraft(applicationId, buildPayload());
      const msg = res?.data?.message || "Draft saved.";
      setFeedback({ type: "success", message: msg });
      toast.success(msg);
    } catch (err) {
      const msg = getErrorMessage(err, "Unable to save draft.");
      setFeedback({ type: "error", message: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleRaiseQuery = async () => {
    if (!applicationId) return;
    if (!form.remarks.trim()) {
      setFeedback({ type: "error", message: "Please enter remarks explaining the query for the RM." });
      return;
    }
    try {
      setSaving(true);
      setFeedback({ type: "", message: "" });
      const res = await bmApi.raiseQuery(applicationId, buildPayload());
      const msg = res?.data?.message || "Query sent back to RM.";
      toast.success(msg);
      await loadReview();
    } catch (err) {
      setFeedback({ type: "error", message: getErrorMessage(err, "Unable to raise query.") });
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async () => {
    if (!applicationId) return;
    if (!form.remarks.trim()) {
      setFeedback({ type: "error", message: "Please enter rejection remarks before rejecting." });
      return;
    }
    try {
      setSaving(true);
      setFeedback({ type: "", message: "" });
      const res = await bmApi.rejectCase(applicationId, buildPayload());
      const msg = res?.data?.message || "Lead rejected.";
      toast.success(msg);
      await loadReview();
    } catch (err) {
      setFeedback({ type: "error", message: getErrorMessage(err, "Unable to reject lead.") });
    } finally {
      setSaving(false);
    }
  };

  const handleApproveToPartner = async () => {
    if (!applicationId) return;
    if (!form.partnerId) {
      setFeedback({
        type: "error",
        message: "Select an onboarded active Partner to send this lead to.",
      });
      setActiveTab("decision");
      return;
    }
    try {
      setSaving(true);
      setFeedback({ type: "", message: "" });
      const res = await bmApi.approveToPartner(applicationId, buildPayload());
      const msg = res?.data?.message || "Lead approved and sent to partner.";
      toast.success(msg);
      await loadReview();
    } catch (err) {
      setFeedback({
        type: "error",
        message: getErrorMessage(err, "Unable to approve and send lead to partner."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReassignPartner = async () => {
    if (!applicationId || !form.partnerId) return;
    try {
      setSaving(true);
      setFeedback({ type: "", message: "" });
      const res = await bmApi.reassignPartner(applicationId, {
        partnerId: Number(form.partnerId),
        partnerRemarks: form.partnerRemarks.trim() || form.remarks.trim(),
      });
      const msg = res?.data?.message || "Partner updated.";
      toast.success(msg);
      setFeedback({ type: "success", message: msg });
      await loadReview();
    } catch (err) {
      setFeedback({ type: "error", message: getErrorMessage(err, "Unable to update partner.") });
    } finally {
      setSaving(false);
    }
  };

  /* =========================================================
     QUEUE PAGE (/bmReview)
  ========================================================= */
  if (isQueuePage) {
    return (
      <div className="space-y-5 pb-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              BM Review &amp; Partner Dispatch
            </h1>
            <p className="mt-1 text-[13px] text-slate-500">
              Review RM-submitted leads and documents, approve or reject them, and dispatch approved cases to onboarded partners.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/bmApproved"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FaHandshake className="text-emerald-600" />
              Sent to Partners
            </Link>
            <button
              type="button"
              onClick={() => loadQueue()}
              disabled={queueLoading}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3.5 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60"
            >
              <FaSyncAlt className={queueLoading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>
        </div>

        {/* Filter Bar & Status Tabs */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {QUEUE_TABS.map((tab) => {
                const active = queueStatus === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setQueueStatus(tab.key)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-[#2563eb] bg-[#2563eb] text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lead, applicant, RM, partner..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-8 pr-3 text-sm text-slate-800 outline-none focus:border-[#2563eb] focus:bg-white"
              />
            </div>
          </div>
        </div>

        {queueError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {queueError}
          </div>
        )}

        {/* Mobile Cards (< md) */}
        <div className="space-y-3 md:hidden">
          {queueLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              Loading cases...
            </div>
          ) : filteredApplications.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              No leads found in this filter.
            </div>
          ) : (
            filteredApplications.map((item) => (
              <div
                key={`bm-card-${item.id}`}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900">
                        {item.applicationNumber || `APP-${item.id}`}
                      </span>
                      {item.productCode || item.productName ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {item.productCode || item.productName}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-sm font-medium text-slate-800">
                      {item.customerName || "—"}
                    </p>
                    <p className="text-xs text-slate-500">
                      RM: {item.rmName || "—"} • {item.mobileNumber || "—"}
                    </p>
                  </div>
                  <StatusPill status={item.status} />
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 text-xs">
                  <div>
                    <span className="block text-[10px] text-slate-400">Amount</span>
                    <span className="font-semibold text-slate-800">{formatCurrency(item.requestedAmount)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400">Readiness</span>
                    <span className="font-medium text-slate-700">
                      {item.visitCount ?? 0}V / {item.documentCount ?? 0}D
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400">Partner</span>
                    <span className="truncate font-medium text-emerald-700">
                      {item.sentToPartnerName || "Not routed"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(`/bmReview/${item.id}`)}
                  className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563eb] text-xs font-semibold text-white hover:bg-[#1d4ed8]"
                >
                  {String(item.status || "").toUpperCase() === "BM_PENDING" ? "Review & Decide" : "View Details"}
                  <FaChevronRight size={10} />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:block">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Lead / Product</th>
                  <th className="px-4 py-3">Applicant</th>
                  <th className="px-4 py-3">Assigned RM</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Visits &amp; Docs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Sent Partner</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queueLoading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                      Loading leads...
                    </td>
                  </tr>
                ) : filteredApplications.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                      No leads found for this filter.
                    </td>
                  </tr>
                ) : (
                  filteredApplications.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {item.applicationNumber || `APP-${item.id}`}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {item.productName || item.productCode || "Standard LAP"}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-800">{item.customerName || "—"}</div>
                        <div className="text-xs text-slate-500">
                          {item.mobileNumber || "—"} {item.panNumber ? `• ${item.panNumber}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-800">{item.rmName || "—"}</div>
                        <div className="text-xs text-slate-400">{item.rmLocation || ""}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-slate-900">
                        {formatCurrency(item.requestedAmount)}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className="mr-1.5 inline-flex rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                          {item.visitCount ?? 0} Visits
                        </span>
                        <span className="inline-flex rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
                          {item.documentCount ?? 0} Docs
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusPill status={item.status} />
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-700">
                        {item.sentToPartnerName ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-700">
                            <FaHandshake size={10} />
                            {item.sentToPartnerName}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/bmReview/${item.id}`)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8]"
                        >
                          {String(item.status || "").toUpperCase() === "BM_PENDING" ? "Review" : "Open"}
                          <FaChevronRight size={9} />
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

  /* =========================================================
     DETAIL REVIEW PAGE (/bmReview/:applicationId)
  ========================================================= */
  if (detailLoading) {
    return (
      <div className="flex min-h-[340px] items-center justify-center rounded-xl border border-slate-200 bg-white">
        <div className="text-center text-sm text-slate-500">Loading lead details for BM review...</div>
      </div>
    );
  }

  if (detailError) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate("/bmReview")}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <FaArrowLeft size={11} /> Back to BM Review Queue
        </button>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-700">
          {detailError}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate("/bmReview")}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <FaArrowLeft size={11} /> Back to BM Review Queue
        </button>
        <Link
          to={`/applications/${applicationId}`}
          className="text-xs font-semibold text-[#2563eb] hover:underline"
        >
          Open Full Application View →
        </Link>
      </div>

      {/* Header + 4-step Simplified Journey */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                {application?.applicationNumber || `Lead #${applicationId}`}
              </h1>
              <StatusPill status={application?.status} />
              {application?.productName && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {application.productName}
                </span>
              )}
              {partnerRouting?.sentToPartnerName && (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <FaHandshake size={11} /> Partner: {partnerRouting.sentToPartnerName}
                </span>
              )}
              {verificationMedia?.geoCheck?.status === "VERIFIED" && (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <FaMapMarkerAlt size={10} /> Same Area Verified ({verificationMedia.geoCheck.distanceKm} km)
                </span>
              )}
              {verificationMedia?.geoCheck?.status === "WARNING" && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  <FaExclamationTriangle size={10} /> Location Gap ({verificationMedia.geoCheck.distanceKm} km)
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Applicant: <strong className="text-slate-700">{application?.customerName || "—"}</strong> •
              RM: <strong className="text-slate-700">{application?.rmName || "—"}</strong> •
              Requested: <strong className="text-slate-700">{formatCurrency(application?.requestedAmount)}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isActionablePending && (
              <>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <FaSave size={11} /> Save Draft
                </button>
                <button
                  type="button"
                  onClick={handleRaiseQuery}
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                >
                  <FaRegCommentDots size={11} /> Query to RM
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <FaTimesCircle size={11} /> Reject
                </button>
                <button
                  type="button"
                  onClick={handleApproveToPartner}
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563eb] px-4 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                >
                  <FaHandshake size={12} /> Approve &amp; Send to Partner
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4-Step Simplified Journey */}
        <div className="overflow-x-auto border-t border-slate-100 px-5 py-3">
          <div className="flex min-w-[600px] items-center">
            {stages.map((stage, index) => {
              const completed = stage.status === "completed";
              const current = stage.status === "current";
              return (
                <div key={stage.key} className="flex flex-1 items-center">
                  <div className="flex items-center gap-2">
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                        completed
                          ? "bg-emerald-500 text-white"
                          : current
                          ? "bg-[#2563eb] text-white ring-4 ring-blue-100"
                          : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {completed ? <FaCheck size={8} /> : index + 1}
                    </span>
                    <span
                      className={`whitespace-nowrap text-xs font-semibold ${
                        current ? "text-[#2563eb]" : completed ? "text-slate-700" : "text-slate-400"
                      }`}
                    >
                      {stage.label}
                    </span>
                  </div>
                  {index < stages.length - 1 && (
                    <div className={`mx-3 h-px flex-1 ${completed ? "bg-emerald-300" : "bg-slate-200"}`} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {feedback.message && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {[
          { key: "overview", label: "Applicant & Overview" },
          { key: "docs_visits", label: `Documents (${documents.length}) & Visits (${visits.length})` },
          { key: "property_fin", label: "Property & Financials" },
          { key: "decision", label: "BM Decision & Partner Routing" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === t.key
                ? "bg-[#2563eb] text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Applicant &amp; Business</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DetailField label="Full Name" value={applicant.fullName || application?.customerName} />
              <DetailField label="Mobile" value={applicant.mobile || application?.mobileNumber} />
              <DetailField label="Email" value={applicant.email} />
              <DetailField label="Customer Type" value={applicant.customerType} />
              <DetailField label="Occupation" value={applicant.occupationType} />
              <DetailField label="Business Name" value={applicant.businessName} />
              <DetailField
                label="Current Address"
                value={[
                  addressSummary?.current?.address,
                  addressSummary?.current?.city,
                  addressSummary?.current?.state,
                  addressSummary?.current?.pincode,
                ]
                  .filter(Boolean)
                  .join(", ")}
              />
              <DetailField
                label="Permanent Address"
                value={[
                  addressSummary?.permanent?.address,
                  addressSummary?.permanent?.city,
                  addressSummary?.permanent?.state,
                  addressSummary?.permanent?.pincode,
                ]
                  .filter(Boolean)
                  .join(", ")}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-sm font-bold text-slate-900">KYC, Bureau &amp; RM Recommendation</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DetailField
                label="PAN"
                value={`${kycSummary?.panNumber || "—"} ${kycSummary?.panVerified ? "(Verified)" : ""}`}
              />
              <DetailField
                label="Aadhaar"
                value={`${kycSummary?.aadhaarNumber || "—"} ${kycSummary?.aadhaarVerified ? "(Verified)" : ""}`}
              />
              <DetailField label="Bureau Score" value={bureauSummary?.score} />
              <DetailField label="Bureau Status" value={bureauSummary?.status} />
              <DetailField
                label="RM Recommended Amount"
                value={formatCurrency(rmRecommendation?.recommendedAmount)}
              />
              <DetailField label="RM Decision" value={rmRecommendation?.recommendation} />
              <div className="sm:col-span-2">
                <DetailField label="RM Remarks" value={rmRecommendation?.remarks} />
              </div>
            </div>
          </div>

          {(verificationMedia?.rmSelfieUrl || verificationMedia?.rmWithCustomerPhotoUrl) && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Employee Identity &amp; Field Geo-Consistency
                </h3>
                {verificationMedia?.geoCheck?.status === "VERIFIED" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    <FaMapMarkerAlt size={10} /> GPS Consistent ({verificationMedia.geoCheck.distanceKm} km apart)
                  </span>
                )}
                {verificationMedia?.geoCheck?.status === "WARNING" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    <FaExclamationTriangle size={10} /> Review Location Gap ({verificationMedia.geoCheck.distanceKm} km apart)
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                  {verificationMedia?.rmSelfieUrl ? (
                    <img
                      src={resolveUploadUrl(verificationMedia.rmSelfieUrl)}
                      alt="Registered RM Selfie"
                      className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-xl border border-slate-200 bg-white text-[11px] text-slate-400">
                      No Selfie
                    </div>
                  )}
                  <div className="text-xs">
                    <p className="font-bold text-slate-900">{application?.rmName || "RM"}</p>
                    <p className="text-slate-500">Registered Employee Selfie</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                  {verificationMedia?.rmWithCustomerPhotoUrl ? (
                    <img
                      src={resolveUploadUrl(verificationMedia.rmWithCustomerPhotoUrl)}
                      alt="RM with Customer"
                      className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-xl border border-slate-200 bg-white text-[11px] text-amber-600">
                      Pending
                    </div>
                  )}
                  <div className="text-xs">
                    <p className="font-bold text-slate-900">RM + Lead Customer Photo</p>
                    <p className="text-slate-500">
                      {verificationMedia?.rmWithCustomerPhotoAt
                        ? formatDateTime(verificationMedia.rmWithCustomerPhotoAt)
                        : "Not captured yet"}
                    </p>
                    {verificationMedia?.rmWithCustomerLat && verificationMedia?.rmWithCustomerLng && (
                      <p className="font-mono text-[10px] text-slate-400">
                        GPS: {Number(verificationMedia.rmWithCustomerLat).toFixed(4)}, {Number(verificationMedia.rmWithCustomerLng).toFixed(4)}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Documents & Field Visits */}
      {activeTab === "docs_visits" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <FaFileAlt className="text-[#2563eb]" /> Uploaded Documents ({documents.length})
            </h3>
            {documents.length === 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-800">
                No documents have been uploaded for this lead yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {documents.map((doc) => {
                  const fullUrl = resolveUploadUrl(doc.fileUrl);
                  return (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-800">
                          {doc.documentName || doc.fileName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {doc.documentSource || doc.documentType} • {formatDateTime(doc.createdAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {fullUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewDoc({ ...doc, fullUrl })}
                            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <FaEye size={10} /> View
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <FaMapMarkerAlt className="text-emerald-600" /> Field Visits ({visits.length})
            </h3>
            {visits.length === 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-800">
                No field visits recorded for this lead yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {visits.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">
                        {String(v.visitType || "").replace(/_/g, " ")}
                      </span>
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {v.visitResult || v.visitStatus || "Saved"}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">{v.remarks || "No remarks"}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Date: {v.visitDate || "—"}
                      {v.latitude && v.longitude ? ` • GPS: ${Number(v.latitude).toFixed(4)}, ${Number(v.longitude).toFixed(4)}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Property & Financials */}
      {activeTab === "property_fin" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Collateral Property</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DetailField label="Property Type" value={propertySummary?.type} />
              <DetailField label="Ownership" value={propertySummary?.ownershipType} />
              <DetailField label="Market Value" value={formatCurrency(propertySummary?.marketValue)} />
              <DetailField label="Distress Value" value={formatCurrency(propertySummary?.distressValue)} />
              <DetailField
                label="Indicative LTV"
                value={propertySummary?.indicativeLtv != null ? `${propertySummary.indicativeLtv}%` : "—"}
              />
              <DetailField
                label="Property Location"
                value={[
                  propertySummary?.address,
                  propertySummary?.city,
                  propertySummary?.state,
                  propertySummary?.pincode,
                ]
                  .filter(Boolean)
                  .join(", ")}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Financials &amp; Banking</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DetailField label="Monthly Income" value={formatCurrency(financialSummary?.monthlyIncome)} />
              <DetailField label="Eligible Amount" value={formatCurrency(financialSummary?.eligibleAmount)} />
              <DetailField label="FOIR" value={financialSummary?.foir != null ? `${financialSummary.foir}%` : "—"} />
              <DetailField label="Bank Name" value={bankSummary?.bankName} />
              <DetailField label="Account Number" value={bankSummary?.accountNumber} />
              <DetailField label="IFSC" value={bankSummary?.ifsc} />
            </div>
          </div>
        </div>
      )}

      {/* Tab 4 (also visible below or focused): BM Decision & Partner Dispatch */}
      <section
        className={`rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
          activeTab === "decision" ? "ring-2 ring-blue-500/20" : ""
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              BM Review Decision &amp; Onboarded Partner Dispatch
            </h3>
            <p className="text-xs text-slate-500">
              Approve and assign to an onboarded partner, return to RM with a query, or reject the lead.
            </p>
          </div>
          <button
            type="button"
            onClick={selectAllChecklist}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <FaCheckDouble size={11} />
            {allCompleted ? "Uncheck All" : `Check All (${completedCount}/${checklist.length})`}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left: Checklist */}
          <div className="space-y-2">
            {checklist.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={Boolean(item.checked)}
                  onChange={() => toggleChecklist(item.id)}
                  disabled={!isActionablePending}
                  className="h-4 w-4 rounded border-slate-300 text-[#2563eb] focus:ring-[#2563eb]"
                />
                <span className={item.checked ? "font-semibold text-slate-900" : "text-slate-700"}>
                  {item.title}
                </span>
              </label>
            ))}
          </div>

          {/* Right: Partner Selection & Remarks */}
          <div className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Select Onboarded Partner (Required for Approval)
              </label>
              <select
                value={form.partnerId}
                onChange={(e) => setForm((p) => ({ ...p, partnerId: e.target.value }))}
                disabled={!isActionablePending && !isAlreadyApproved}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-[#2563eb]"
              >
                <option value="">— Choose Active Partner —</option>
                {activePartners.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.name} ({pt.code})
                  </option>
                ))}
              </select>
              {activePartners.length === 0 && (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700">
                  <FaExclamationTriangle size={10} /> No active partners found. Onboard one in Partners first.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Partner Dispatch Note (Optional)
              </label>
              <input
                type="text"
                value={form.partnerRemarks}
                onChange={(e) => setForm((p) => ({ ...p, partnerRemarks: e.target.value }))}
                disabled={!isActionablePending && !isAlreadyApproved}
                placeholder="Note for partner submission / handover..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#2563eb]"
              />
            </div>

            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  BM Decision Remarks (Required for Query / Reject)
                </label>
                <div className="flex items-center gap-2">
                  {isActionablePending && (
                    <VoiceNoteButton
                      disabled={saving}
                      onTranscript={(text) =>
                        setForm((p) => {
                          const combined = p.remarks ? `${p.remarks.trim()} ${text}` : text;
                          return { ...p, remarks: combined.slice(0, 500) };
                        })
                      }
                    />
                  )}
                  <span className="text-[11px] text-slate-400">{form.remarks.length}/500</span>
                </div>
              </div>
              <textarea
                rows={4}
                maxLength={500}
                value={form.remarks}
                onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                disabled={!isActionablePending}
                placeholder="Enter approval remarks, query instructions for RM, or rejection reason..."
                className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800 outline-none focus:border-[#2563eb]"
              />
            </div>

            {isAlreadyApproved && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <div>
                  <span className="font-semibold">
                    Approved &amp; sent to {partnerRouting?.sentToPartnerName || "Partner"}
                  </span>
                  {partnerRouting?.sentToPartnerAt && (
                    <span className="ml-1 text-emerald-700">
                      on {formatDateTime(partnerRouting.sentToPartnerAt)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleReassignPartner}
                  disabled={saving || !form.partnerId}
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  Update Partner
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div
          onClick={() => setPreviewDoc(null)}
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="min-w-0">
                <h4 className="truncate text-sm font-bold text-slate-900">
                  {previewDoc.documentName || previewDoc.fileName}
                </h4>
                <p className="text-xs text-slate-500">{previewDoc.mimeType}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewDoc.fullUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Open in New Tab
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                >
                  <FaTimes />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4 text-center">
              {String(previewDoc.mimeType || "").includes("pdf") ? (
                <iframe
                  title={previewDoc.fileName}
                  src={previewDoc.fullUrl}
                  className="h-[70vh] w-full rounded-lg bg-white"
                />
              ) : (
                <img
                  src={previewDoc.fullUrl}
                  alt={previewDoc.fileName}
                  className="mx-auto max-h-[70vh] rounded-lg object-contain shadow"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
