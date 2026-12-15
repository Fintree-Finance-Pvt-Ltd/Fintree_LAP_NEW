import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FaCheck } from "react-icons/fa";
import { HiSparkles } from "react-icons/hi";
import { useNavigate, useParams } from "react-router-dom";

import { bmApi } from "../../BM/bmApi.js";
import { partnerApi } from "../../Partners/partnerapi.js";
import { rmApi } from "../rmApi.js";

function getLoginDetails() {
  try {
    const raw = localStorage.getItem("loginDetails");
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getUserRole() {
  const loginDetails = getLoginDetails();
  const roles =
    loginDetails?.user?.roles ||
    loginDetails?.roles ||
    loginDetails?.user?.role ||
    [];

  if (Array.isArray(roles)) {
    return String(roles[0] || "").toUpperCase();
  }

  return String(roles || "").toUpperCase();
}

const WORKFLOW_STEPS = [
  { id: 1, label: "Lead Created", status: "completed" },
  { id: 2, label: "Visits & Geo", status: "completed" },
  { id: 3, label: "KYC & Documents", status: "completed" },
  { id: 4, label: "BM Review & Partner", status: "current" },
];

export default function SubmitToBM() {
  const { applicationId: routeApplicationId } = useParams();
  const navigate = useNavigate();

  const [applicationId, setApplicationId] = useState(routeApplicationId || "");
  const [message, setMessage] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [sourcingQuality, setSourcingQuality] = useState("Good");
  const [geoDecision, setGeoDecision] = useState("Within Policy");
  const [preliminaryEligibility, setPreliminaryEligibility] = useState("Eligible");
  const [remarks, setRemarks] = useState("");

  const queryClient = useQueryClient();

  const role = getUserRole();
  const isBM = ["BM", "CLUSTER_MANAGER", "STATE_HEAD", "ADMIN"].includes(role);
  const isRM = role === "RM";

  const pageConfig = useMemo(() => {
    if (isBM) {
      return {
        title: "Branch Manager Review & Partner Dispatch",
        subtitle: "Verify lead details & documents, then approve to an onboarded partner, query RM, or reject.",
        buttonText: "Approve & Send to Partner",
        loadingText: "Sending to Partner...",
        successText: "Lead approved by BM and sent to partner successfully.",
        allowedStatuses: ["BM_PENDING", "SUBMITTED_TO_BM", "BM_REVIEW"],
      };
    }

    return {
      title: "Submit Case to Branch Manager",
      subtitle: "Select an application for final RM quality check and submission to BM.",
      buttonText: "Submit to BM",
      loadingText: "Submitting to BM...",
      successText: "Application submitted to BM successfully.",
      allowedStatuses: ["LEAD_CREATED", "IN_PROGRESS", "BM_QUERY", "IMD_COLLECTED"],
    };
  }, [isBM]);

  const applications = useQuery({
    queryKey: ["submit-applications", role],
    queryFn: () => rmApi.applications({ page: 1, limit: 100 }),
  });

  const partnersQuery = useQuery({
    queryKey: ["active-partners-list"],
    queryFn: () => partnerApi.list(),
    enabled: isBM,
  });

  const activePartners = useMemo(() => {
    const raw = partnersQuery.data?.data?.data ?? partnersQuery.data?.data ?? partnersQuery.data ?? [];
    return Array.isArray(raw)
      ? raw.filter((p) => String(p.status || "").toUpperCase() === "ACTIVE")
      : [];
  }, [partnersQuery.data]);

  const selectedId = applicationId || routeApplicationId || "";
  const applicationList = useMemo(
    () => applications.data?.data ?? [],
    [applications.data],
  );

  const filteredApplications = useMemo(() => {
    return applicationList.filter((item) =>
      pageConfig.allowedStatuses.includes(String(item.status || "").toUpperCase())
    );
  }, [applicationList, pageConfig.allowedStatuses]);

  const selectedApplication = applicationList.find(
    (item) => String(item.id) === String(selectedId)
  );

  const profile = useQuery({
    queryKey: ["customer-profile", selectedId],
    queryFn: () => rmApi.getCustomerProfile(selectedId),
    enabled: Boolean(selectedId),
    retry: false,
  });

  const documents = useQuery({
    queryKey: ["documents", selectedId],
    queryFn: () => rmApi.documents(selectedId),
    enabled: Boolean(selectedId),
  });

  const profileData = profile.data?.data;
  const docsData = documents.data?.data ?? [];

  const checklistItems = [
    { id: 1, label: "Source and partner attribution verified" },
    { id: 2, label: "Duplicate PAN/mobile reviewed" },
    { id: 3, label: "Geo within 50 KM or exception attached" },
    { id: 4, label: "Loan purpose acceptable" },
    { id: 5, label: "Applicant contacted by BM/team" },
    { id: 6, label: "Customer/business/property visits acceptable" },
    { id: 7, label: "Minimum document set complete" },
    { id: 8, label: "No material negative field finding" },
  ];

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["submit-applications", role] }),
      queryClient.invalidateQueries({ queryKey: ["rm-applications"] }),
      queryClient.invalidateQueries({ queryKey: ["rm-application", selectedId] }),
      queryClient.invalidateQueries({ queryKey: ["customer-profile", selectedId] }),
      queryClient.invalidateQueries({ queryKey: ["rm-workflow", selectedId] }),
      queryClient.invalidateQueries({ queryKey: ["rm-dashboard"] }),
    ]);
  };

  const submit = useMutation({
    mutationFn: async ({ id, actionType = "APPROVE" }) => {
      if (!id) throw new Error("Please select an application first.");
      if (!isBM) {
        return rmApi.submitToBm(id);
      }

      if (actionType === "QUERY") {
        if (!remarks.trim()) throw new Error("Enter remarks before raising a query to RM.");
        return bmApi.raiseQuery(id, { remarks: remarks.trim() });
      }
      if (actionType === "REJECT") {
        if (!remarks.trim()) throw new Error("Enter rejection remarks before rejecting.");
        return bmApi.rejectCase(id, { remarks: remarks.trim() });
      }
      if (!partnerId) {
        throw new Error("Please select an onboarded active Partner before approving.");
      }
      return bmApi.approveToPartner(id, {
        partnerId: Number(partnerId),
        sourcingQuality,
        geoDecision,
        preliminaryEligibility,
        remarks: remarks.trim(),
      });
    },
    onSuccess: async (response) => {
      setMessage(response?.data?.message || pageConfig.successText);
      await invalidateAll();
    },
    onError: (error) => {
      setMessage(
        error?.response?.data?.message ||
          error?.message ||
          "Unable to perform action."
      );
    },
  });

  if (!isRM && !isBM) {
    return (
      <div className="p-6 text-slate-800">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm font-semibold text-rose-700">
          This page is only available for RM and BM users. Current role: {role || "Not found"}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10 text-slate-800">
      {/* Header */}
      <div className="rounded-2xl bg-[#0f172a] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563eb]">
              <HiSparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight sm:text-xl">
                {pageConfig.title}
              </h2>
              <p className="mt-1 text-xs text-slate-300">
                {selectedApplication
                  ? `${selectedApplication.applicationNumber} · ${pageConfig.subtitle}`
                  : pageConfig.subtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedId}
              onChange={(e) => {
                setApplicationId(e.target.value);
                setMessage("");
              }}
              className="h-9 w-full rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-medium text-white outline-none sm:w-60"
            >
              <option value="" className="text-slate-900">
                Select Application
              </option>
              {filteredApplications.map((item) => (
                <option key={item.id} value={item.id} className="text-slate-900">
                  {item.applicationNumber} - {item.customerName}
                </option>
              ))}
            </select>

            {isBM && (
              <>
                <button
                  type="button"
                  disabled={!selectedId || submit.isPending}
                  onClick={() => submit.mutate({ id: Number(selectedId), actionType: "QUERY" })}
                  className="h-9 rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                >
                  Raise Query
                </button>

                <button
                  type="button"
                  disabled={!selectedId || submit.isPending}
                  onClick={() => submit.mutate({ id: Number(selectedId), actionType: "REJECT" })}
                  className="h-9 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
                >
                  Reject
                </button>
              </>
            )}

            <button
              type="button"
              disabled={!selectedId || submit.isPending}
              onClick={() => submit.mutate({ id: Number(selectedId), actionType: "APPROVE" })}
              className="h-9 rounded-lg bg-[#2563eb] px-4 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-50"
            >
              {submit.isPending ? pageConfig.loadingText : pageConfig.buttonText}
            </button>

            {isBM && selectedId && (
              <button
                type="button"
                onClick={() => navigate(`/bmReview/${selectedId}`)}
                className="h-9 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20"
              >
                Full Review
              </button>
            )}
          </div>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm font-semibold text-blue-700">
          {message}
        </div>
      )}

      {/* Simplified 4-step Workflow Indicator */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2 overflow-x-auto">
          {WORKFLOW_STEPS.map((step) => {
            const isCompleted = step.status === "completed";
            const isCurrent = step.status === "current";
            return (
              <div
                key={step.id}
                className="flex min-w-[110px] flex-1 flex-col items-center text-center"
              >
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    isCompleted
                      ? "bg-emerald-500 text-white"
                      : isCurrent
                      ? "border-2 border-[#2563eb] bg-blue-50 text-[#2563eb]"
                      : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {isCompleted ? <FaCheck className="h-3 w-3" /> : step.id}
                </div>
                <span
                  className={`mt-1.5 text-xs font-semibold ${
                    isCurrent ? "text-[#2563eb]" : isCompleted ? "text-slate-800" : "text-slate-400"
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">
              Quality &amp; Readiness Checklist
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {checklistItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3"
                >
                  <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#2563eb] text-white">
                    <FaCheck className="h-2.5 w-2.5" />
                  </div>
                  <p className="text-xs font-medium text-slate-800">{item.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {isBM && (
                <div className="md:col-span-3">
                  <label className="text-xs font-semibold text-slate-700">
                    Onboarded Partner (Required when approving)
                  </label>
                  <select
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-[#2563eb]"
                  >
                    <option value="">— Select Active Partner —</option>
                    {activePartners.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {pt.name} ({pt.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-700">Sourcing Quality</label>
                <select
                  value={sourcingQuality}
                  onChange={(e) => setSourcingQuality(e.target.value)}
                  className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#2563eb]"
                >
                  <option value="Good">Good</option>
                  <option value="Average">Average</option>
                  <option value="Poor">Poor</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Geo Decision</label>
                <select
                  value={geoDecision}
                  onChange={(e) => setGeoDecision(e.target.value)}
                  className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#2563eb]"
                >
                  <option value="Within Policy">Within Policy</option>
                  <option value="Exception Required">Exception Required</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Preliminary Eligibility</label>
                <select
                  value={preliminaryEligibility}
                  onChange={(e) => setPreliminaryEligibility(e.target.value)}
                  className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#2563eb]"
                >
                  <option value="Eligible">Eligible</option>
                  <option value="Ineligible">Ineligible</option>
                </select>
              </div>
            </div>

            <div className="mt-4">
              <label className="text-xs font-semibold text-slate-700">
                {isBM ? "BM Decision Remarks" : "RM Submission Remarks"}
              </label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Add remarks..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs text-slate-800 outline-none focus:border-[#2563eb]"
              />
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">
              Applicant Summary
            </h3>
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              <div className="flex justify-between py-2.5">
                <span className="text-slate-400">Requested Amount</span>
                <span className="font-semibold text-slate-900">
                  {selectedApplication?.requestedAmount
                    ? `₹${Number(selectedApplication.requestedAmount).toLocaleString("en-IN")}`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-400">Monthly Income</span>
                <span className="font-semibold text-slate-900">
                  {profileData?.monthlyIncome
                    ? `₹${Number(profileData.monthlyIncome).toLocaleString("en-IN")}`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-400">FOIR</span>
                <span className="font-semibold text-slate-900">
                  {profileData?.foir ? `${profileData.foir}%` : "—"}
                </span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-400">Documents Uploaded</span>
                <span className="font-semibold text-slate-900">{docsData.length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
