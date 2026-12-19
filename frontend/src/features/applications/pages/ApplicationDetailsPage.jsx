import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  FileText,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Users,
  X,
  ZoomIn,
} from "lucide-react";

import AppCard from "../../../components/common/AppCard.jsx";
import AppLoader from "../../../components/common/AppLoader.jsx";
import CameraSelfieCapture from "../../../components/common/CameraSelfieCapture.jsx";
import PageHeader from "../../../components/common/PageHeader.jsx";
import WorkflowHistory from "../../../components/workflow/WorkflowHistory.jsx";

import { applicationsApi } from "../applicationsApi.js";
import { rmApi } from "../../rm/rmApi.js";
import { buildWorkflowTimeline } from "../../rm/rmUtils.js";
import { useAuth } from "../../../hooks/useAuth.js";
import { getDocumentUrl } from "../../../utils/fileUrl.js";
import { getLastKnownCoords } from "../../../utils/geoUtils.js";
import {
  buildPendingDocsWhatsAppUrl,
  calcHaversineKm,
} from "../../../utils/actionUtils.js";

const unwrapPayload = (response) => {
  if (response?.data?.data !== undefined) {
    return response.data.data;
  }

  if (response?.data !== undefined) {
    return response.data;
  }

  return response ?? null;
};

const unwrapArray = (response) => {
  const payload = response?.data?.data ?? response?.data ?? response ?? [];

  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.rows)) return payload.rows;
  if (Array.isArray(payload?.result)) return payload.result;
  if (Array.isArray(payload?.coApplicants)) return payload.coApplicants;
  if (Array.isArray(payload?.contactPersons)) return payload.contactPersons;
  if (Array.isArray(payload?.documents)) return payload.documents;

  return [];
};

const readValue = (row, keys) => {
  for (const key of keys) {
    const value = row?.[key];

    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return value;
    }
  }

  return "";
};

const normalizeCoApplicant = (row) => ({
  id: readValue(row, ["id", "coApplicantId", "co_applicant_id"]),
  name: readValue(row, [
    "name",
    "fullName",
    "full_name",
    "customerName",
    "customer_name",
  ]),
  mobile: readValue(row, [
    "mobile",
    "mobileNumber",
    "mobile_number",
    "phone",
    "phoneNumber",
  ]),
  email: readValue(row, ["email", "emailId", "email_id"]),
  pan: readValue(row, ["panNumber", "pan_number", "pan"]),
  aadhaar: readValue(row, [
    "aadhaarNumber",
    "aadhaar_number",
    "aadharNumber",
    "aadhar_number",
  ]),
  relationship: readValue(row, ["relationship", "relation"]),
  occupation: readValue(row, [
    "occupation",
    "occupationType",
    "occupation_type",
  ]),
  monthlyIncome: readValue(row, ["monthlyIncome", "monthly_income", "income"]),
});

const normalizeContactPerson = (row) => ({
  id: readValue(row, ["id", "contactPersonId", "contact_person_id"]),
  name: readValue(row, [
    "name",
    "fullName",
    "full_name",
    "contactName",
    "contact_name",
  ]),
  mobile: readValue(row, [
    "mobile",
    "mobileNumber",
    "mobile_number",
    "phone",
    "phoneNumber",
  ]),
  email: readValue(row, ["email", "emailId", "email_id"]),
  designation: readValue(row, ["designation", "role"]),
  relationship: readValue(row, ["relationship", "relation"]),
});

const valueOrDash = (value) => {
  const finalValue = String(value ?? "").trim();
  return finalValue || "—";
};

const formatLabel = (value) => {
  if (!value) return "—";

  return String(value)
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatAmount = (value) => {
  const number = Number(value);

  if (!Number.isFinite(number) || number <= 0) {
    return "—";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(number);
};

const formatDateTime = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};



function InfoTile({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 sm:p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p className="mt-1 break-words text-xs font-semibold text-slate-800 sm:text-sm">
        {String(value ?? "").trim() || "—"}
      </p>
    </div>
  );
}

function SectionTitle({ title, subtitle }) {
  return (
    <div className="mb-5">
      <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
        {title}
      </h3>

      {subtitle && (
        <p className="mt-1 text-xs font-medium text-slate-400">{subtitle}</p>
      )}
    </div>
  );
}

function normalizeRoles(user) {
  const roles = user?.roles;

  if (!roles) return [];

  return Array.isArray(roles)
    ? roles.map((role) => String(role).toUpperCase())
    : [String(roles).toUpperCase()];
}

export default function ApplicationDetailsPage() {
  const navigate = useNavigate();
  const { applicationId } = useParams();
  const queryClient = useQueryClient();

  const { user } = useAuth();
  const roles = normalizeRoles(user);
  const canSubmitToBm = roles.some((r) =>
    ["RM", "BM", "ADMIN", "CLUSTER_MANAGER", "STATE_HEAD"].includes(r),
  );
  const canBmReview = roles.some((r) =>
    ["BM", "ADMIN", "CLUSTER_MANAGER", "STATE_HEAD"].includes(r),
  );

  const [showAllDocuments, setShowAllDocuments] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");
  const [mobileSection, setMobileSection] = useState("ALL");
  const [showFieldPhotoModal, setShowFieldPhotoModal] = useState(false);
  const [showCompareLightbox, setShowCompareLightbox] = useState(false);
  const [fieldPhotoError, setFieldPhotoError] = useState("");

  const uploadFieldPhoto = useMutation({
    mutationFn: async (file) => {
      const formData = new FormData();
      formData.append("file", file);
      const cached = getLastKnownCoords();
      if (cached?.latitude && cached?.longitude) {
        formData.append("latitude", String(cached.latitude));
        formData.append("longitude", String(cached.longitude));
      }
      return rmApi.uploadRmWithCustomerPhoto(applicationId, formData);
    },
    onSuccess: async () => {
      setFieldPhotoError("");
      setShowFieldPhotoModal(false);
      await queryClient.invalidateQueries({
        queryKey: ["application", applicationId],
      });
    },
    onError: (err) => {
      setFieldPhotoError(
        err?.response?.data?.message ||
          err?.message ||
          "Unable to upload field verification photo.",
      );
    },
  });

  const submitToBm = useMutation({
    mutationFn: () => rmApi.submitToBm(applicationId),

    onSuccess: async (response) => {
      setSubmitMessage(
        response?.data?.message || "Application submitted to BM successfully.",
      );

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["application", applicationId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["rm-workflow", applicationId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["workflow-history", applicationId],
        }),
      ]);
    },

    onError: (error) => {
      setSubmitMessage(
        error?.response?.data?.message ||
          error?.message ||
          "Unable to submit to BM.",
      );
    },
  });

  const applicationQuery = useQuery({
    queryKey: ["application", applicationId],
    queryFn: () => applicationsApi.get(applicationId),
    enabled: Boolean(applicationId),
  });

  const workflowQuery = useQuery({
    queryKey: ["rm-workflow", applicationId],
    queryFn: () => rmApi.workflowStatus(applicationId),
    enabled: Boolean(applicationId),
  });

  const historyQuery = useQuery({
    queryKey: ["workflow-history", applicationId],
    queryFn: () => rmApi.workflowHistory(applicationId),
    enabled: Boolean(applicationId),
  });

  const documentsQuery = useQuery({
    queryKey: ["rm-documents", applicationId],
    queryFn: () => rmApi.documents(applicationId),
    enabled: Boolean(applicationId),
  });

  const coApplicantsQuery = useQuery({
    queryKey: ["co-applicants", applicationId],
    queryFn: () => rmApi.getCoApplicants(applicationId),
    enabled: Boolean(applicationId),
  });

  const contactPersonsQuery = useQuery({
    queryKey: ["contact-persons", applicationId],
    queryFn: () => rmApi.getContactPersons(applicationId),
    enabled: Boolean(applicationId),
  });

  const fieldVisitsQuery = useQuery({
    queryKey: ["field-visits", applicationId],
    queryFn: () => rmApi.getFieldVisits(applicationId),
    enabled: Boolean(applicationId),
  });

  const geoLocationsQuery = useQuery({
    queryKey: ["geo-locations", applicationId],
    queryFn: () => rmApi.getGeoLocations(applicationId),
    enabled: Boolean(applicationId),
  });

  const chargesQuery = useQuery({
    queryKey: ["charges-receipts", applicationId],
    queryFn: () => rmApi.getChargeSchedule(applicationId),
    enabled: Boolean(applicationId),
    retry: false,
  });

  const isLoading =
    applicationQuery.isLoading ||
    workflowQuery.isLoading ||
    documentsQuery.isLoading;

  if (isLoading) {
    return <AppLoader />;
  }

  const application = unwrapPayload(applicationQuery.data);

  if (!application) {
    return <div className="p-6">Application not found</div>;
  }

  const workflowFlags = unwrapPayload(workflowQuery.data) ?? {};
  const appStageUpper = String(application.stage || "").toUpperCase();
  const appStatusUpper = String(application.status || "").toUpperCase();
  const isBmReached =
    Boolean(workflowFlags.submittedToBm) ||
    appStageUpper === "BM" ||
    [
      "SUBMITTED_TO_BM",
      "BM_PENDING",
      "BM_QUERY",
      "BM_APPROVED",
      "BM_REJECTED",
    ].includes(appStatusUpper) ||
    Boolean(application.sentToPartnerId);
  const isBmDecided =
    ["BM_APPROVED", "BM_REJECTED"].includes(appStatusUpper) ||
    Boolean(application.sentToPartnerId);

  const baseTimeline = buildWorkflowTimeline({
    ...workflowFlags,
    submittedToBm: isBmReached,
  });

  const workflowSteps = [
    ...baseTimeline,
    {
      key: "bmDecision",
      label:
        appStatusUpper === "BM_REJECTED"
          ? "BM Rejected"
          : application.sentToPartner?.name
            ? `Sent to ${application.sentToPartner.name}`
            : "BM Decision & Partner Routing",
      completed: isBmDecided,
      rejected: appStatusUpper === "BM_REJECTED",
    },
  ];

  const documents = unwrapArray(documentsQuery.data);

  const coApplicants = unwrapArray(coApplicantsQuery.data)
    .map(normalizeCoApplicant)
    .filter((item) => item.name || item.mobile || item.pan || item.aadhaar);

  const contactPersons = unwrapArray(contactPersonsQuery.data)
    .map(normalizeContactPerson)
    .filter(
      (item) => item.name || item.mobile || item.email || item.designation,
    );

  const fieldVisits = unwrapArray(fieldVisitsQuery.data);
  const geoLocations = unwrapArray(geoLocationsQuery.data);
  const charges = unwrapArray(chargesQuery.data);
  const historyItems = unwrapArray(historyQuery.data);

  const visibleDocuments = showAllDocuments ? documents : documents.slice(0, 3);

  const hiddenDocumentCount = Math.max(documents.length - 3, 0);

  // const completedSteps = workflowSteps.filter(
  //   (step) => step.completed,
  // ).length;
  // const progress = workflowSteps.length
  //   ? Math.round((completedSteps / workflowSteps.length) * 100)
  //   : 0;

  const applicant = {
    name: application.customerName,
    mobile:
      application.mobile || application.mobileNumber || application.phoneNumber,
    email: application.email || application.emailId,
    pan: application.pan || application.panNumber,
    aadhaar: application.aadhaarNumber,
    occupation: application.occupationType || application.occupation,
    businessName: application.businessName,
  };

  const geoRefPoint =
    fieldVisits.find((v) => v?.latitude && v?.longitude) ||
    geoLocations.find((g) => g?.latitude && g?.longitude) ||
    null;

  const geoConsistencyKm = calcHaversineKm(
    application.rmWithCustomerLat,
    application.rmWithCustomerLng,
    geoRefPoint?.latitude,
    geoRefPoint?.longitude,
  );

  const missingDocHints = [];
  if (!application.rmWithCustomerPhotoUrl) {
    missingDocHints.push("RM + Customer Live Verification Photo");
  }
  if (fieldVisits.length === 0) {
    missingDocHints.push("Field Visit Inspection");
  }
  if (documents.length < 4) {
    missingDocHints.push("Pending KYC, Bank Statement & Property Documents");
  }
  const whatsappDocsUrl = buildPendingDocsWhatsAppUrl({
    mobile: applicant.mobile,
    customerName: applicant.name,
    applicationNumber: application.applicationNumber,
    missingItems: missingDocHints,
    bmRemarks: appStatusUpper === "BM_QUERY" ? application.bmRemarks : "",
  });

  return (
    <div className="space-y-4 text-slate-800 sm:space-y-6">
      <div className="mx-auto max-w-[1600px] space-y-4 sm:space-y-6">
        {/* Top Mobile/Desktop Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          {applicant.mobile && (
            <a
              href={`tel:${String(applicant.mobile).replace(/[^\d+]/g, "")}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
            >
              <Phone className="h-3.5 w-3.5" />
              Call Applicant
            </a>
          )}
        </div>

        {/* Header */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-xs sm:rounded-3xl sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
            {/* Left Column: Details */}
            <div className="max-w-xl space-y-3 sm:space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-600" />
                  Live Case Profile
                </div>
                {Number(application.requestedAmount) > 0 && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold tabular-nums text-slate-800">
                    {formatAmount(application.requestedAmount)}
                  </span>
                )}
              </div>

              <PageHeader
                title={
                  application.applicationNumber ||
                  `Application #${applicationId}`
                }
                subtitle={application.customerName || "Applicant case details"}
                className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
              />

              {/* Badges */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
                  Stage:{" "}
                  <strong className="font-semibold text-slate-900">
                    {formatLabel(application.stage)}
                  </strong>
                </span>

                <span
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    appStatusUpper === "BM_APPROVED"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : appStatusUpper === "BM_REJECTED"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : appStatusUpper === "BM_QUERY"
                          ? "border-amber-200 bg-amber-50 text-amber-700"
                          : "border-blue-200 bg-blue-50 text-blue-700"
                  }`}
                >
                  Status: {formatLabel(application.status)}
                </span>

                {(application.productName || application.product?.name) && (
                  <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
                    Product:{" "}
                    <strong className="font-bold">
                      {application.productName || application.product?.name}
                      {(application.productCode || application.product?.code)
                        ? ` (${application.productCode || application.product?.code})`
                        : ""}
                    </strong>
                  </span>
                )}
              </div>

              {(application.sentToPartner?.name || application.bmRemarks) && (
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 text-xs text-slate-700">
                  {application.sentToPartner?.name && (
                    <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <Building2 className="h-3.5 w-3.5" />
                      Routed to Partner: {application.sentToPartner.name}
                    </div>
                  )}
                  {application.bmRemarks && (
                    <p className="mt-1 text-slate-600">
                      <span className="font-semibold">BM Remarks:</span>{" "}
                      {application.bmRemarks}
                    </p>
                  )}
                </div>
              )}

              {(canSubmitToBm || canBmReview || whatsappDocsUrl) && (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {canSubmitToBm && appStageUpper === "RM" && (
                    <button
                      type="button"
                      disabled={submitToBm.isPending}
                      onClick={() => {
                        setSubmitMessage("");
                        submitToBm.mutate();
                      }}
                      className="inline-flex w-full items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-xs transition-all hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-fit"
                    >
                      {submitToBm.isPending ? "Submitting..." : "Submit to BM"}
                    </button>
                  )}

                  {whatsappDocsUrl && (
                    <a
                      href={whatsappDocsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-4 w-4" />
                      WhatsApp Docs Reminder
                    </a>
                  )}

                  {canBmReview &&
                    appStageUpper === "BM" &&
                    appStatusUpper === "BM_PENDING" && (
                      <Link
                        to={`/bmReview/${application.id}`}
                        className="inline-flex w-full items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-xs transition-all hover:bg-emerald-700 sm:w-fit"
                      >
                        BM Review &amp; Send to Partner →
                      </Link>
                    )}

                  {submitMessage && (
                    <span className="text-xs font-bold text-blue-700">
                      {submitMessage}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Right Column: Key Metrics Grid */}
            <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-4 lg:w-[460px]">
              {[
                { label: "Documents", count: documents.length },
                { label: "Co-Applicants", count: coApplicants.length },
                { label: "Contacts", count: contactPersons.length },
                { label: "Visits", count: fieldVisits.length },
              ].map((metric, i) => (
                <div
                  key={i}
                  className="group rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 transition-all hover:border-blue-300 hover:bg-blue-50/30 sm:p-4"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-[11px]">
                    {metric.label}
                  </p>
                  <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900 group-hover:text-blue-600 sm:mt-2 sm:text-3xl">
                    {metric.count}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Employee Identity Verification (Anti-Proxy Check) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:rounded-3xl sm:p-6">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                  Employee Identity Verification (Anti-Proxy Check)
                </h3>
                <p className="text-xs text-slate-500">
                  Compare the creator&apos;s first-login baseline selfie against the live field photo taken with the lead customer.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {geoConsistencyKm !== null && (
                <span
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-nums ${
                    geoConsistencyKm <= 15
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {geoConsistencyKm <= 15
                    ? `Same Area Verified (${geoConsistencyKm} km)`
                    : `Location Gap (${geoConsistencyKm} km)`}
                </span>
              )}
              {(application.creator?.selfieUrl || application.rmWithCustomerPhotoUrl) && (
                <button
                  type="button"
                  onClick={() => setShowCompareLightbox(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                  Compare Side-by-Side
                </button>
              )}

              {canSubmitToBm && (
                <button
                  type="button"
                  onClick={() => {
                    setFieldPhotoError("");
                    setShowFieldPhotoModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {application.rmWithCustomerPhotoUrl
                    ? "Update Lead Photo"
                    : "Capture RM + Customer Photo"}
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Left: Creator Baseline Selfie */}
            <div className="flex gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <button
                type="button"
                disabled={!application.creator?.selfieUrl}
                onClick={() => setShowCompareLightbox(true)}
                className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white disabled:cursor-default sm:h-28 sm:w-28"
              >
                {application.creator?.selfieUrl ? (
                  <img
                    src={getDocumentUrl(application.creator.selfieUrl)}
                    alt="Employee Baseline Selfie"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] font-semibold text-slate-400">
                    <Users className="h-5 w-5" />
                    No Selfie
                  </div>
                )}
              </button>

              <div className="min-w-0 flex-1 space-y-1">
                <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
                  Registered Employee Selfie
                </span>
                <p className="truncate text-sm font-bold text-slate-900">
                  {application.creator?.name || "Creator Not Linked"}
                </p>
                <p className="text-xs text-slate-500">
                  {application.creator?.mobile || "—"}
                </p>
                <p className="text-[11px] text-slate-400">
                  {application.creator?.selfieCapturedAt
                    ? `Registered: ${formatDateTime(application.creator.selfieCapturedAt)}`
                    : "Baseline selfie not captured yet"}
                </p>
              </div>
            </div>

            {/* Right: RM + Lead Person Photo */}
            <div className="flex gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <button
                type="button"
                disabled={!application.rmWithCustomerPhotoUrl}
                onClick={() => setShowCompareLightbox(true)}
                className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white disabled:cursor-default sm:h-28 sm:w-28"
              >
                {application.rmWithCustomerPhotoUrl ? (
                  <img
                    src={getDocumentUrl(application.rmWithCustomerPhotoUrl)}
                    alt="RM with Lead Person"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] font-semibold text-amber-600">
                    <Camera className="h-5 w-5" />
                    Pending
                  </div>
                )}
              </button>

              <div className="min-w-0 flex-1 space-y-1">
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    application.rmWithCustomerPhotoUrl
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  RM + Lead Person Field Photo
                </span>
                <p className="truncate text-sm font-bold text-slate-900">
                  {application.customerName || "Customer Visit Photo"}
                </p>
                <p className="text-[11px] text-slate-500">
                  {application.rmWithCustomerPhotoAt
                    ? `Captured: ${formatDateTime(application.rmWithCustomerPhotoAt)}`
                    : "Not captured during lead creation"}
                </p>
                {application.rmWithCustomerLat && application.rmWithCustomerLng && (
                  <p className="font-mono text-[10px] text-slate-400">
                    GPS: {application.rmWithCustomerLat}, {application.rmWithCustomerLng}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Quick Section Switcher */}
        <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 xl:hidden">
          {[
            { id: "ALL", label: "All Details", icon: Users },
            { id: "DOCS", label: `Documents (${documents.length})`, icon: FileText },
            { id: "AUDIT", label: `Timeline & Audit (${historyItems.length})`, icon: CheckCircle2 },
            { id: "GEO", label: `Visits & Geo (${geoLocations.length})`, icon: MapPin },
          ].map((pill) => {
            const Icon = pill.icon;
            const active = mobileSection === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setMobileSection(pill.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-3">
          {/* Left */}
          <div
            className={`space-y-4 sm:space-y-6 xl:col-span-2 ${
              mobileSection === "DOCS" || mobileSection === "AUDIT" ? "hidden xl:block" : ""
            }`}
          >
            <div
              className={
                mobileSection === "GEO"
                  ? "hidden space-y-4 sm:space-y-6 xl:block"
                  : "space-y-4 sm:space-y-6"
              }
            >
                <AppCard className="p-4 sm:p-6">
                  <SectionTitle
                    title="Collected Applicant Details"
                    subtitle="Primary applicant data fetched from application API."
                  />

                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 sm:gap-4">
                    <InfoTile label="Applicant Name" value={applicant.name} />
                    <InfoTile label="Mobile" value={applicant.mobile} />
                    <InfoTile label="Email" value={applicant.email} />
                    <InfoTile label="PAN" value={applicant.pan} />
                    <InfoTile label="Aadhaar / OVD" value={applicant.aadhaar} />
                    <InfoTile
                      label="Occupation"
                      value={formatLabel(applicant.occupation)}
                    />
                    <InfoTile
                      label="Business Name"
                      value={applicant.businessName}
                    />
                    <InfoTile
                      label="Application Stage"
                      value={formatLabel(application.stage)}
                    />
                    <InfoTile
                      label="Application Status"
                      value={formatLabel(application.status)}
                    />
                  </div>
                </AppCard>

                <AppCard className="p-4 sm:p-6">
                  <SectionTitle
                    title="Address & Property Details"
                    subtitle="Address, collateral and valuation details collected during lead creation."
                  />

                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 sm:gap-4">
                    <InfoTile
                      label="Property Category"
                      value={application.propertyCategory}
                    />
                    <InfoTile
                      label="Property Type"
                      value={application.propertyType}
                    />
                    <InfoTile
                      label="Property Value"
                      value={formatAmount(
                        application.marketValue || application.propertyValue,
                      )}
                    />
                    <InfoTile
                      label="Property Address"
                      value={application.propertyAddress}
                    />
                    <InfoTile
                      label="City"
                      value={application.propertyCity || application.city}
                    />
                    <InfoTile
                      label="State"
                      value={application.propertyState || application.state}
                    />
                    <InfoTile
                      label="Pincode"
                      value={application.propertyPincode || application.pinCode}
                    />
                  </div>
                </AppCard>

                <AppCard className="p-4 sm:p-6">
                  <SectionTitle
                    title="Co-Applicant Details"
                    subtitle="Co-applicant details fetched from co-applicant API."
                  />

              {coApplicantsQuery.isLoading ? (
                <div className="rounded-2xl bg-slate-50 p-6 text-sm font-bold text-slate-400">
                  Loading co-applicants...
                </div>
              ) : coApplicants.length ? (
                <div className="space-y-4">
                  {coApplicants.map((item, index) => (
                    <div
                      key={item.id || index}
                      className="rounded-3xl border border-slate-100 bg-gradient-to-br from-white to-slate-50 p-5 shadow-sm"
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-[10px] font-extrabold uppercase tracking-wide text-slate-400">
                            Co-Applicant {index + 1}
                          </p>
                          <h4 className="mt-1 text-lg font-extrabold text-slate-900">
                            {valueOrDash(item.name)}
                          </h4>
                        </div>

                        <span className="rounded-full bg-blue-50 px-3 py-1 text-[10px] font-extrabold uppercase text-blue-700">
                          {formatLabel(item.relationship)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <InfoTile label="Mobile" value={item.mobile} />
                        <InfoTile label="Email" value={item.email} />
                        <InfoTile label="PAN" value={item.pan} />
                        <InfoTile label="Aadhaar / OVD" value={item.aadhaar} />
                        <InfoTile
                          label="Occupation"
                          value={formatLabel(item.occupation)}
                        />
                        <InfoTile
                          label="Monthly Income"
                          value={formatAmount(item.monthlyIncome)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm font-bold text-slate-400">
                  No co-applicant details found from API.
                </div>
              )}
            </AppCard>

            <AppCard className="p-4 sm:p-6">
              <SectionTitle
                title="Contact Person Details"
                subtitle="Contact/reference details fetched from contact person API."
              />

              {contactPersonsQuery.isLoading ? (
                <div className="rounded-2xl bg-slate-50 p-6 text-sm font-bold text-slate-400">
                  Loading contact persons...
                </div>
              ) : contactPersons.length ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {contactPersons.map((item, index) => (
                    <div
                      key={item.id || index}
                      className="rounded-3xl border border-slate-100 bg-gradient-to-br from-white to-indigo-50/30 p-5 shadow-sm"
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-[10px] font-extrabold uppercase tracking-wide text-slate-400">
                            Contact Person {index + 1}
                          </p>
                          <h4 className="mt-1 text-lg font-extrabold text-slate-900">
                            {valueOrDash(item.name)}
                          </h4>
                        </div>

                        <span className="rounded-full bg-indigo-50 px-3 py-1 text-[10px] font-extrabold uppercase text-indigo-700">
                          {formatLabel(item.relationship)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        <InfoTile label="Mobile" value={item.mobile} />
                        <InfoTile label="Email" value={item.email} />
                        <InfoTile
                          label="Designation"
                          value={item.designation}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm font-bold text-slate-400">
                  No contact person details found from API.
                </div>
              )}
            </AppCard>
            </div>

            <AppCard className="p-4 sm:p-6">
              <SectionTitle
                title="Verification, Geo & Charges"
                subtitle="Additional details collected from visits, geo-location and charges APIs."
              />

              <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                <InfoTile label="Field Visits" value={fieldVisits.length} />
                <InfoTile label="Geo Locations" value={geoLocations.length} />
                <InfoTile label="Charges / Receipts" value={charges.length} />
              </div>

              {geoLocations.length > 0 && (
                <div className="mt-5 rounded-2xl border border-slate-100 bg-slate-50/80 p-5">
                  <h4 className="mb-3 text-sm font-extrabold text-slate-800">
                    Latest Geo Location
                  </h4>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <InfoTile
                      label="Latitude"
                      value={geoLocations[0]?.latitude}
                    />
                    <InfoTile
                      label="Longitude"
                      value={geoLocations[0]?.longitude}
                    />
                    <InfoTile
                      label="Captured At"
                      value={formatDateTime(
                        geoLocations[0]?.createdAt ||
                          geoLocations[0]?.created_at,
                      )}
                    />
                  </div>
                </div>
              )}
            </AppCard>
          </div>

          {/* Right */}
          <div className="space-y-4 sm:space-y-6">
            <div className={mobileSection === "AUDIT" || mobileSection === "GEO" ? "hidden xl:block" : ""}>
            <AppCard className="p-4 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                    Document Card
                  </h3>
                  <p className="mt-1 text-xs font-medium text-slate-400">
                    Showing {visibleDocuments.length} of {documents.length}{" "}
                    documents.
                  </p>
                </div>

                <span className="rounded-full bg-blue-50 px-3 py-1 text-[10px] font-extrabold text-blue-700">
                  {documents.length} Files
                </span>
              </div>

              {documents.length ? (
                <>
                  <div className="space-y-3">
                    {visibleDocuments.map((document) => {
                      const documentUrl = getDocumentUrl(document);

                      return (
                        <div
                          key={document.id}
                          className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-extrabold text-slate-800">
                                {document.documentName ||
                                  document.document_name ||
                                  document.documentType ||
                                  document.document_type ||
                                  "Document"}
                              </p>

                              <p
                                className="mt-1 truncate text-xs font-semibold text-slate-400"
                                title={document.fileName || document.file_name}
                              >
                                {document.fileName || document.file_name || "—"}
                              </p>

                              <div className="mt-3 flex flex-wrap gap-2">
                                <span className="rounded-md bg-white px-2 py-1 text-[10px] font-bold text-slate-500 ring-1 ring-slate-200">
                                  {document.documentType ||
                                    document.document_type ||
                                    "OTHER"}
                                </span>

                                <span className="rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-100">
                                  {document.status || "UPLOADED"}
                                </span>
                              </div>
                            </div>

                            {documentUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  window.open(
                                    documentUrl,
                                    "_blank",
                                    "noopener,noreferrer",
                                  )
                                }
                                className="shrink-0 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-extrabold text-blue-700 transition-all hover:bg-blue-100"
                              >
                                View
                              </button>
                            ) : (
                              <span className="text-xs font-bold text-slate-400">
                                —
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {documents.length > 3 && (
                    <button
                      type="button"
                      onClick={() =>
                        setShowAllDocuments((previous) => !previous)
                      }
                      className="mt-4 w-full rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-extrabold uppercase tracking-wide text-blue-700 transition-all hover:bg-blue-100"
                    >
                      {showAllDocuments
                        ? "Show Only 3 Documents"
                        : `Show All Documents (${hiddenDocumentCount} More)`}
                    </button>
                  )}
                </>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm font-bold text-slate-400">
                  No documents found from API.
                </div>
              )}
            </AppCard>
            </div>

            <div className={`space-y-4 sm:space-y-6 ${mobileSection === "DOCS" || mobileSection === "GEO" ? "hidden xl:block" : ""}`}>
            <AppCard className="p-4 sm:p-6">
              <SectionTitle
                title="Live Activity Timeline"
                subtitle="Live workflow progress across RM, BM & Partner."
              />

              <div className="relative space-y-5 border-l-2 border-slate-200 pl-5">
                {workflowSteps.map((item, index) => {
                  const firstPendingIndex = workflowSteps.findIndex(
                    (step) => !step.completed,
                  );

                  const isCurrent =
                    !item.completed && index === firstPendingIndex;

                  return (
                    <div key={item.key || item.label} className="relative">
                      <span
                        className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white ${
                          item.rejected
                            ? "bg-rose-500"
                            : item.completed
                              ? "bg-emerald-500"
                              : isCurrent
                                ? "bg-blue-600"
                                : "bg-slate-300"
                        }`}
                      />

                      <p
                        className={`text-sm font-extrabold ${
                          item.rejected
                            ? "text-rose-700"
                            : item.completed || isCurrent
                              ? "text-slate-800"
                              : "text-slate-400"
                        }`}
                      >
                        {item.label}
                      </p>

                      <p className="mt-0.5 text-xs font-medium text-slate-400">
                        {item.rejected
                          ? "Rejected"
                          : item.completed
                            ? "Completed"
                            : isCurrent
                              ? "Current step"
                              : "Pending"}
                      </p>
                    </div>
                  );
                })}
              </div>
            </AppCard>

            <AppCard className="p-4 sm:p-6">
              <SectionTitle
                title="Audit Logs & History"
                subtitle="Workflow transition history & remarks."
              />

              <WorkflowHistory items={historyItems} />
            </AppCard>
            </div>
          </div>
        </div>
      </div>

      {showFieldPhotoModal && (
        <div className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                aria-label="Close camera modal"
                onClick={() => setShowFieldPhotoModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CameraSelfieCapture
              title="Capture RM + Lead Person Photo"
              subtitle="Take a clear live photo showing both the employee and the lead customer."
              initialFacingMode="environment"
              allowCameraSwitch={true}
              confirmLabel="Save Verification Photo"
              busy={uploadFieldPhoto.isPending}
              error={fieldPhotoError}
              onCancel={() => setShowFieldPhotoModal(false)}
              onConfirmFile={(file) => uploadFieldPhoto.mutate(file)}
            />
          </div>
        </div>
      )}

      {showCompareLightbox && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6">
          <div className="max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Identity Comparison — {application.applicationNumber || `#${applicationId}`}
                </h3>
                <p className="text-xs text-slate-500">
                  Creator: {application.creator?.name || "Unknown"} ({application.creator?.mobile || "—"})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close comparison"
                onClick={() => setShowCompareLightbox(false)}
                className="rounded-xl bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  1. Employee Registered Selfie
                </div>
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 aspect-[4/3]">
                  {application.creator?.selfieUrl ? (
                    <img
                      src={getDocumentUrl(application.creator.selfieUrl)}
                      alt="Registered Employee Selfie"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs font-semibold text-slate-400">
                      Not Captured
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {application.creator?.selfieCapturedAt
                    ? `Captured: ${formatDateTime(application.creator.selfieCapturedAt)}`
                    : "No baseline selfie recorded"}
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  2. RM + Lead Person Field Photo
                </div>
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 aspect-[4/3]">
                  {application.rmWithCustomerPhotoUrl ? (
                    <img
                      src={getDocumentUrl(application.rmWithCustomerPhotoUrl)}
                      alt="RM with Lead Person"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs font-semibold text-amber-600">
                      Not Captured Yet
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {application.rmWithCustomerPhotoAt
                    ? `Captured: ${formatDateTime(application.rmWithCustomerPhotoAt)}`
                    : "No field photo recorded"}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
