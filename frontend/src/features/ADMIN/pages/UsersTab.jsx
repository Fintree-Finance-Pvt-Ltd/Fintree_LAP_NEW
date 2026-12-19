import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  FaCheck,
  FaEdit,
  FaExchangeAlt,
  FaPlus,
  FaSearch,
  FaStar,
  FaTimes,
  FaTrashAlt,
  FaUserCheck,
} from "react-icons/fa";

import { usersApi } from "../userApi";
import { hierarchyApi } from "../hierarchyApi";
import { productsApi } from "../productsApi";
import { partnerApi } from "../../Partners/partnerapi.js";

const SALES_ROLES_REQUIRING_STATE = new Set([
  "STATE_HEAD",
  "CLUSTER_MANAGER",
  "BM",
  "RM",
]);

const ROLES_REQUIRING_MANAGER = new Set([
  "CLUSTER_MANAGER",
  "BM",
  "RM",
]);

const REPORTING_HINT = {
  RM: "RM can report to a Branch Manager (BM) or directly to a Cluster Manager in the selected state.",
  BM: "BM can report to a Cluster Manager or directly to the State Head in the selected state.",
  CLUSTER_MANAGER: "Cluster Manager reports to a State Head in the selected state.",
  STATE_HEAD: "State Head oversees the selected state (reporting manager optional).",
};

const informationCards = [
  {
    title: "Sales hierarchy",
    points: [
      "Country -> State -> State Head -> Cluster Manager -> BM -> RM",
      "RMs report to a Branch Manager (BM) or directly to a Cluster Manager",
      "BMs report to Cluster Manager or directly to State Head",
      "Cluster Managers report to the State Head",
    ],
  },
  {
    title: "Authentication & identity",
    points: [
      "Login via registered mobile number and password",
      "Email address is optional during user onboarding",
      "Role + geography + reporting line scope",
      "No circular reporting chains allowed",
    ],
  },
  {
    title: "Lifecycle",
    points: [
      "Joiner / mover / leaver workflow",
      "Reassign reporting managers anytime via Edit",
      "Inactive users blocked from login and approvals",
      "Session and download audit",
    ],
  },
];

const emptyFormState = {
  name: "",
  mobile: "",
  email: "",
  password: "",
  roleId: "",
  countryId: "",
  stateId: "",
  reportingTo: "",
  location: "",
  partnerId: "",
  productIds: [],
};

function getErrorMessage(error, fallbackMessage) {
  const message =
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    fallbackMessage;

  return Array.isArray(message) ? message.join(", ") : String(message);
}

function isCanceledRequest(error) {
  return (
    error?.name === "CanceledError" ||
    error?.code === "ERR_CANCELED" ||
    error?.message === "canceled" ||
    error?.message === "Canceled"
  );
}

function unwrapArray(response, keys = []) {
  const candidates = [];
  for (const key of keys) {
    candidates.push(response?.data?.data?.[key], response?.data?.[key], response?.[key]);
  }
  candidates.push(response?.data?.data, response?.data, response);
  return candidates.find((item) => Array.isArray(item)) ?? [];
}

function StatusBadge({ children }) {
  const value = String(children || "").toLowerCase();
  const isInactive = value === "inactive" || value === "disabled";

  return (
    <span
      className={`inline-flex min-w-[80px] items-center justify-center rounded-full border px-3.5 py-1.5 text-xs font-bold shadow-sm ${
        isInactive
          ? "border-slate-200 bg-slate-100 text-slate-600"
          : "border-emerald-200 bg-emerald-50 text-emerald-700"
      }`}
    >
      {children}
    </span>
  );
}

function UserFormModal({
  mode = "add",
  open,
  user = null,
  onClose,
  onSubmit,
  submitting = false,
  submitError = "",
  roles = [],
  rolesLoading = false,
  rolesError = "",
  onRetryRoles,
  countries = [],
  countriesLoading = false,
  partners = [],
  partnersLoading = false,
  products = [],
  productsLoading = false,
}) {
  const isEdit = mode === "edit";
  const [form, setForm] = useState(emptyFormState);
  const [states, setStates] = useState([]);
  const [statesLoading, setStatesLoading] = useState(false);
  const [managers, setManagers] = useState([]);
  const [managersLoading, setManagersLoading] = useState(false);
  const [error, setError] = useState("");

  const selectedRole = useMemo(
    () => roles.find((r) => String(r.id) === String(form.roleId)) || null,
    [roles, form.roleId],
  );
  const selectedRoleCode = String(selectedRole?.code || "").toUpperCase();
  const requiresState = SALES_ROLES_REQUIRING_STATE.has(selectedRoleCode);
  const requiresManager = ROLES_REQUIRING_MANAGER.has(selectedRoleCode);

  useEffect(() => {
    if (!open) return;

    if (isEdit && user) {
      setForm({
        name: user.name === "-" ? "" : user.name || "",
        mobile: user.mobile || "",
        email: user.email && user.email !== "-" ? user.email : "",
        password: "",
        roleId: user.roleId ? String(user.roleId) : "",
        countryId: user.countryId ? String(user.countryId) : "",
        stateId: user.stateId ? String(user.stateId) : "",
        reportingTo: user.reportingTo ? String(user.reportingTo) : "",
        location:
          user.location === "-" || user.location === "Not Assigned"
            ? ""
            : user.location || "",
        partnerId: user.partnerId ? String(user.partnerId) : "",
        productIds: Array.isArray(user.productIds)
          ? user.productIds.map(Number)
          : Array.isArray(user.products)
            ? user.products.map((p) => Number(p.id))
            : [],
      });
    } else {
      const defaultCountry = countries.length === 1 ? String(countries[0].id) : "";
      setForm({ ...emptyFormState, countryId: defaultCountry });
    }
    setError("");
  }, [open, isEdit, user, countries]);

  useEffect(() => {
    if (!open || !form.countryId) {
      setStates([]);
      return;
    }

    let cancelled = false;
    setStatesLoading(true);
    hierarchyApi
      .getStates(form.countryId)
      .then((res) => {
        if (!cancelled) {
          setStates(unwrapArray(res, ["states"]));
        }
      })
      .catch(() => {
        if (!cancelled) setStates([]);
      })
      .finally(() => {
        if (!cancelled) setStatesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, form.countryId]);

  useEffect(() => {
    if (!open || !selectedRoleCode) {
      setManagers([]);
      return;
    }

    let cancelled = false;
    setManagersLoading(true);
    hierarchyApi
      .getReportingManagers({
        roleCode: selectedRoleCode,
        stateId: form.stateId || undefined,
        countryId: form.countryId || undefined,
        excludeUserId: isEdit && user?.id ? user.id : undefined,
      })
      .then((res) => {
        if (!cancelled) {
          setManagers(unwrapArray(res, ["managers"]));
        }
      })
      .catch(() => {
        if (!cancelled) setManagers([]);
      })
      .finally(() => {
        if (!cancelled) setManagersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, selectedRoleCode, form.stateId, form.countryId, isEdit, user?.id]);

  if (!open || (isEdit && !user)) {
    return null;
  }

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "countryId") {
        next.stateId = "";
        next.reportingTo = "";
      } else if (name === "stateId" || name === "roleId") {
        next.reportingTo = "";
      }
      return next;
    });
    setError("");
  };

  const handleToggleProduct = (productId) => {
    const id = Number(productId);
    setForm((prev) => {
      const current = Array.isArray(prev.productIds) ? prev.productIds : [];
      const exists = current.includes(id);
      return {
        ...prev,
        productIds: exists
          ? current.filter((item) => item !== id)
          : [...current, id],
      };
    });
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const name = form.name.trim();
    const mobileDigits = form.mobile.replace(/[^\d]/g, "");
    const email = form.email.trim().toLowerCase();

    if (!name) {
      setError("Full name is required.");
      return;
    }

    if (mobileDigits.length < 10 || mobileDigits.length > 15) {
      setError("Mobile number must contain 10 to 15 digits.");
      return;
    }

    if (!isEdit && String(form.password).length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (isEdit && form.password && String(form.password).length < 8) {
      setError("New password must contain at least 8 characters.");
      return;
    }

    if (!form.roleId) {
      setError("Please select a role.");
      return;
    }

    if (requiresState && (!form.countryId || !form.stateId)) {
      setError("Country and State are required for the selected role.");
      return;
    }

    if (requiresManager && !form.reportingTo) {
      setError("Please select a reporting manager for this role.");
      return;
    }

    try {
      await onSubmit({
        name,
        mobile: mobileDigits,
        email: email || undefined,
        password: form.password || undefined,
        roleId: Number(form.roleId),
        countryId: form.countryId ? Number(form.countryId) : null,
        stateId: form.stateId ? Number(form.stateId) : null,
        reportingTo: form.reportingTo ? Number(form.reportingTo) : null,
        location: form.location.trim() || undefined,
        partnerId: form.partnerId ? Number(form.partnerId) : null,
        productIds: Array.isArray(form.productIds) ? form.productIds : [],
      });
    } catch (submissionError) {
      console.error("User save failed:", submissionError);
    }
  };

  const inputClasses =
    "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="my-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-slate-800">
              {isEdit ? "Edit User" : "Add User"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {isEdit
                ? "Update user details, login mobile, role, and reporting hierarchy."
                : "Create a new user with mobile login and sales reporting hierarchy."}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600 transition hover:bg-slate-200"
          >
            <FaTimes />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Full name *</span>
              <input
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="Enter full name"
                disabled={submitting}
                className={inputClasses}
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Mobile number *</span>
              <input
                name="mobile"
                type="tel"
                inputMode="numeric"
                value={form.mobile}
                onChange={handleChange}
                placeholder="10-digit mobile number"
                disabled={submitting}
                className={inputClasses}
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Email address (Optional)</span>
              <input
                name="email"
                type="email"
                value={form.email}
                onChange={handleChange}
                placeholder="name@fintree.in (optional)"
                disabled={submitting}
                className={inputClasses}
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>{isEdit ? "New password (Optional)" : "Password *"}</span>
              <input
                name="password"
                type="password"
                value={form.password}
                onChange={handleChange}
                placeholder={isEdit ? "Leave blank to keep current" : "Minimum 8 characters"}
                autoComplete="new-password"
                disabled={submitting}
                className={inputClasses}
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Role *</span>
              <select
                name="roleId"
                value={form.roleId}
                onChange={handleChange}
                disabled={rolesLoading || submitting}
                className={inputClasses}
              >
                <option value="">
                  {rolesLoading ? "Loading roles..." : "Select role"}
                </option>
                {roles.map((role) => (
                  <option key={role.id} value={String(role.id)}>
                    {role.name}
                  </option>
                ))}
              </select>
              {rolesError && (
                <button
                  type="button"
                  onClick={onRetryRoles}
                  className="text-left text-xs font-bold text-indigo-600"
                >
                  Retry loading roles
                </button>
              )}
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Country {requiresState ? "*" : "(Optional)"}</span>
              <select
                name="countryId"
                value={form.countryId}
                onChange={handleChange}
                disabled={countriesLoading || submitting}
                className={inputClasses}
              >
                <option value="">
                  {countriesLoading ? "Loading countries..." : "Select country"}
                </option>
                {countries.map((country) => (
                  <option key={country.id} value={String(country.id)}>
                    {country.name} ({country.code})
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>State {requiresState ? "*" : "(Optional)"}</span>
              <select
                name="stateId"
                value={form.stateId}
                onChange={handleChange}
                disabled={!form.countryId || statesLoading || submitting}
                className={inputClasses}
              >
                <option value="">
                  {!form.countryId
                    ? "Select country first"
                    : statesLoading
                      ? "Loading states..."
                      : states.length === 0
                        ? "No states in country"
                        : "Select state"}
                </option>
                {states.map((state) => (
                  <option key={state.id} value={String(state.id)}>
                    {state.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Reporting manager {requiresManager ? "*" : "(Optional)"}</span>
              <select
                name="reportingTo"
                value={form.reportingTo}
                onChange={handleChange}
                disabled={managersLoading || submitting || !selectedRoleCode}
                className={inputClasses}
              >
                <option value="">
                  {!selectedRoleCode
                    ? "Select role first"
                    : managersLoading
                      ? "Loading eligible managers..."
                      : managers.length === 0
                        ? "No eligible managers found"
                        : "Select reporting manager"}
                </option>
                {managers.map((manager) => (
                  <option key={manager.id} value={String(manager.id)}>
                    {manager.name} ({manager.roleName || manager.roleCode})
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Branch / Area (Optional)</span>
              <input
                name="location"
                value={form.location}
                onChange={handleChange}
                placeholder="e.g. Andheri West Branch"
                disabled={submitting}
                className={inputClasses}
              />
            </label>

            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>Partner (Optional)</span>
              <select
                name="partnerId"
                value={form.partnerId}
                onChange={handleChange}
                disabled={partnersLoading || submitting}
                className={inputClasses}
              >
                <option value="">
                  {partnersLoading ? "Loading partners..." : "Internal / None"}
                </option>
                {partners.map((partner) => (
                  <option key={partner.id} value={String(partner.id)}>
                    {partner.name}
                    {partner.code ? ` — ${partner.code}` : ""}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid gap-2 text-sm font-semibold text-slate-700 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span>Assigned Products (Single or Multiple)</span>
                <span className="text-xs font-medium text-slate-400">
                  Only checked products show in lead onboarding
                </span>
              </div>
              {productsLoading ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
                  Loading products...
                </div>
              ) : products.length ? (
                <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                  {products.map((product) => {
                    const pid = Number(product.id);
                    const checked = (form.productIds || []).includes(pid);
                    return (
                      <button
                        key={pid}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleToggleProduct(pid)}
                        className={`flex min-h-[38px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          checked
                            ? "border-indigo-500 bg-indigo-600 text-white shadow-xs"
                            : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300"
                        }`}
                      >
                        <span
                          className={`grid h-4 w-4 place-items-center rounded border text-[10px] ${
                            checked
                              ? "border-white/60 bg-white/20 text-white"
                              : "border-slate-300 bg-slate-50 text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                        <span>{product.name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            checked
                              ? "bg-white/20 text-white"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {product.code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-700">
                  No active products found. Add products under Admin → Products first.
                </div>
              )}
            </div>
          </div>

          {REPORTING_HINT[selectedRoleCode] && (
            <p className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700">
              {REPORTING_HINT[selectedRoleCode]}
            </p>
          )}

          {(error || submitError) && (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
              {error || submitError}
            </p>
          )}

          <div className="mt-6 flex flex-col-reverse justify-end gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting || rolesLoading}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  {isEdit ? "Updating..." : "Saving..."}
                </>
              ) : (
                <>
                  <FaCheck />
                  {isEdit ? "Update User" : "Add User"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeleteUserModal({
  open,
  user,
  onClose,
  onConfirm,
  deleting = false,
  deleteError = "",
}) {
  if (!open || !user) return null;

  return (
    <div className="fixed inset-0 z-[110] grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Deactivate User</h2>
            <p className="mt-1 text-sm text-slate-500">
              Disable login access while preserving historical leads, attendance, and audit trail.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600 transition hover:bg-slate-200"
          >
            <FaTimes />
          </button>
        </div>

        <div className="p-6">
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm font-semibold text-slate-800">
              Are you sure you want to deactivate{" "}
              <span className="font-extrabold">{user.name || "this user"}</span>?
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              This will disable login access immediately. Existing leads and audit logs will be kept, and you can reactivate the user anytime.
            </p>
          </div>

          {deleteError && (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
              {deleteError}
            </p>
          )}

          <div className="mt-6 flex flex-col-reverse justify-end gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={deleting}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-bold text-white transition hover:bg-red-500 disabled:opacity-60"
            >
              <FaTrashAlt />
              {deleting ? "Deactivating..." : "Deactivate User"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReassignManagerModal({
  open,
  users = [],
  initialFromManagerId = "",
  onClose,
  onSubmit,
  submitting = false,
  submitError = "",
}) {
  const [fromManagerId, setFromManagerId] = useState("");
  const [toManagerId, setToManagerId] = useState("");
  const [deactivateOldManager, setDeactivateOldManager] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const managerCandidates = useMemo(
    () =>
      users.filter((u) =>
        ["ADMIN", "STATE_HEAD", "CLUSTER_MANAGER", "BM"].includes(
          String(u.roleCode || "").toUpperCase(),
        ),
      ),
    [users],
  );

  useEffect(() => {
    if (!open) return;
    setFromManagerId(initialFromManagerId ? String(initialFromManagerId) : "");
    setToManagerId("");
    setDeactivateOldManager(false);
    setReason("");
    setError("");
  }, [open, initialFromManagerId]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fromManagerId || !toManagerId) {
      setError("Please select both the outgoing manager and the new reporting manager.");
      return;
    }
    if (fromManagerId === toManagerId) {
      setError("Outgoing and new manager cannot be the same person.");
      return;
    }
    try {
      await onSubmit({
        fromManagerId: Number(fromManagerId),
        toManagerId: Number(toManagerId),
        deactivateOldManager,
        reason: reason.trim() || undefined,
      });
    } catch {
      // handled by parent
    }
  };

  const inputClasses =
    "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:bg-white";

  return (
    <div className="fixed inset-0 z-[110] grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="text-xl font-bold text-slate-800">
              Replace / Reassign Reporting Manager
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Transfer all reporting team members, pending unlock approvals, and open cases to a new manager.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <FaTimes />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Outgoing Manager (Leaving / Changing) *</span>
            <select
              value={fromManagerId}
              onChange={(e) => {
                setFromManagerId(e.target.value);
                setError("");
              }}
              className={inputClasses}
            >
              <option value="">Select outgoing manager</option>
              {managerCandidates.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name} ({m.role}) {m.stateName ? `• ${m.stateName}` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>New Reporting Manager *</span>
            <select
              value={toManagerId}
              onChange={(e) => {
                setToManagerId(e.target.value);
                setError("");
              }}
              className={inputClasses}
            >
              <option value="">Select new manager</option>
              {managerCandidates
                .filter((m) => String(m.id) !== String(fromManagerId))
                .map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.name} ({m.role}) {m.stateName ? `• ${m.stateName}` : ""}
                  </option>
                ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Reason (Optional)</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Manager resigned / appointed replacement"
              className={inputClasses}
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={deactivateOldManager}
              onChange={(e) => setDeactivateOldManager(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
            <span>Deactivate outgoing user (mark as left/inactive)</span>
          </label>

          {(error || submitError) && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
              {error || submitError}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <FaExchangeAlt />
              {submitting ? "Reassigning..." : "Reassign Team"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ReassignLeadsModal({
  open,
  users = [],
  onClose,
  onSubmit,
  submitting = false,
  submitError = "",
}) {
  const [fromRmId, setFromRmId] = useState("");
  const [toRmId, setToRmId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const rmCandidates = useMemo(
    () =>
      users.filter((u) => String(u.roleCode || "").toUpperCase() === "RM"),
    [users],
  );

  const activeRmTargets = useMemo(
    () =>
      rmCandidates.filter(
        (u) => u.isActive && String(u.id) !== String(fromRmId),
      ),
    [rmCandidates, fromRmId],
  );

  useEffect(() => {
    if (!open) return;
    setFromRmId("");
    setToRmId("");
    setReason("");
    setError("");
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fromRmId || !toRmId) {
      setError("Please select both source RM and target RM.");
      return;
    }
    if (fromRmId === toRmId) {
      setError("Source and target RM cannot be the same user.");
      return;
    }
    try {
      await onSubmit({
        fromRmId: Number(fromRmId),
        toRmId: Number(toRmId),
        reason: reason.trim() || undefined,
      });
    } catch {
      // handled by parent
    }
  };

  const inputClasses =
    "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:bg-white";

  return (
    <div className="fixed inset-0 z-[110] grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 sm:px-6 sm:py-5">
          <div>
            <h2 className="text-lg font-bold text-slate-800 sm:text-xl">
              Transfer RM Leads
            </h2>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">
              Move all leads/applications owned by one RM to another active RM.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <FaTimes />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>From RM (Outgoing / Inactive) *</span>
            <select
              value={fromRmId}
              onChange={(e) => {
                setFromRmId(e.target.value);
                setError("");
              }}
              className={inputClasses}
            >
              <option value="">Select source RM</option>
              {rmCandidates.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name} ({m.mobile}){!m.isActive ? " [Inactive]" : ""}
                  {m.stateName ? ` • ${m.stateName}` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>To RM (Active Replacement) *</span>
            <select
              value={toRmId}
              onChange={(e) => {
                setToRmId(e.target.value);
                setError("");
              }}
              className={inputClasses}
            >
              <option value="">Select target RM</option>
              {activeRmTargets.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name} ({m.mobile})
                  {m.stateName ? ` • ${m.stateName}` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            <span>Reason (Optional)</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. RM resigned / branch territory change"
              className={inputClasses}
            />
          </label>

          {(error || submitError) && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
              {error || submitError}
            </p>
          )}

          <div className="flex flex-col-reverse justify-end gap-2.5 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <FaExchangeAlt />
              {submitting ? "Transferring..." : "Transfer Leads"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function normalizeUser(user) {
  const roleName =
    user?.role?.name ||
    user?.role?.code ||
    (typeof user?.role === "string" ? user.role : null) ||
    user?.roles?.[0]?.name ||
    "Not Assigned";

  return {
    id: user?.userId ?? user?.id,
    name: user?.name || "-",
    mobile: user?.mobile || "-",
    email: user?.email || "",
    role: roleName,
    roleId: Number(user?.role?.id ?? user?.roleId ?? user?.roles?.[0]?.id) || null,
    roleCode: user?.role?.code ?? user?.roleCode ?? user?.roles?.[0]?.code ?? null,
    countryId: user?.countryId ? Number(user.countryId) : null,
    countryName: user?.countryName || "",
    stateId: user?.stateId ? Number(user.stateId) : null,
    stateName: user?.stateName || "",
    reportingTo: user?.reportingTo ? Number(user.reportingTo) : null,
    managerName: user?.managerName || "",
    managerRoleCode: user?.managerRoleCode || "",
    location: user?.location || "",
    partnerId: user?.partnerId ? Number(user.partnerId) : null,
    isActive: user?.isActive ?? String(user?.status || "").toUpperCase() === "ACTIVE",
    isLoginLocked: Boolean(user?.isLoginLocked),
    lockedReason: user?.lockedReason || "",
    status: user?.status || "Active",
    products: Array.isArray(user?.products) ? user.products : [],
    productIds: Array.isArray(user?.productIds)
      ? user.productIds.map(Number)
      : Array.isArray(user?.products)
        ? user.products.map((p) => Number(p.id))
        : [],
  };
}

export default function UsersTab() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");

  const [roles, setRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState("");

  const [countries, setCountries] = useState([]);
  const [countriesLoading, setCountriesLoading] = useState(true);

  const [partners, setPartners] = useState([]);
  const [partnersLoading, setPartnersLoading] = useState(true);

  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);

  const [showAddUser, setShowAddUser] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const [selectedUser, setSelectedUser] = useState(null);
  const [showEditUser, setShowEditUser] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState("");

  const [showDeleteUser, setShowDeleteUser] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [showReassignModal, setShowReassignModal] = useState(false);
  const [reassignFromId, setReassignFromId] = useState("");
  const [reassigning, setReassigning] = useState(false);
  const [reassignError, setReassignError] = useState("");
  const [showTransferLeadsModal, setShowTransferLeadsModal] = useState(false);
  const [transferringLeads, setTransferringLeads] = useState(false);
  const [transferLeadsError, setTransferLeadsError] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState(null);
  const [bannerMessage, setBannerMessage] = useState("");

  const loadUsers = useCallback(
    async (signal) => {
      try {
        setLoading(true);
        setApiError("");
        const response = await usersApi.getUsersRoleAccess({
          signal,
          params: includeInactive ? { includeInactive: "true" } : undefined,
        });
        const list = unwrapArray(response, ["users"]);
        setUsers(list.map(normalizeUser));
      } catch (error) {
        if (isCanceledRequest(error)) return;
        setUsers([]);
        setApiError(getErrorMessage(error, "Unable to load users."));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [includeInactive],
  );

  const loadRoles = useCallback(async (signal) => {
    try {
      setRolesLoading(true);
      setRolesError("");
      const response = await usersApi.getRoles({ signal });
      const list = unwrapArray(response, ["roles"])
        .map((role) => ({
          id: Number(role?.id),
          code: String(role?.code || role?.name || "").toUpperCase().replace(/\s+/g, "_"),
          name: String(role?.name || role?.code || "").trim(),
        }))
        .filter((role) => Number.isInteger(role.id) && role.id > 0 && role.name);
      setRoles(list);
    } catch (error) {
      if (isCanceledRequest(error)) return;
      setRoles([]);
      setRolesError(getErrorMessage(error, "Unable to load roles."));
    } finally {
      if (!signal?.aborted) setRolesLoading(false);
    }
  }, []);

  const loadCountries = useCallback(async () => {
    try {
      setCountriesLoading(true);
      const response = await hierarchyApi.getCountries();
      setCountries(unwrapArray(response, ["countries"]));
    } catch {
      setCountries([]);
    } finally {
      setCountriesLoading(false);
    }
  }, []);

  const loadPartners = useCallback(async () => {
    try {
      setPartnersLoading(true);
      const response = await partnerApi.getPartners();
      const list = unwrapArray(response, ["partners"])
        .filter((p) => String(p?.status || "").toUpperCase() === "ACTIVE")
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
      setPartners(list);
    } catch {
      setPartners([]);
    } finally {
      setPartnersLoading(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    try {
      setProductsLoading(true);
      const response = await productsApi.getProducts({ includeInactive: "false" });
      setProducts(unwrapArray(response, ["products"]));
    } catch {
      setProducts([]);
    } finally {
      setProductsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadUsers(controller.signal);
    loadRoles(controller.signal);
    loadCountries();
    loadPartners();
    loadProducts();
    return () => controller.abort();
  }, [loadUsers, loadRoles, loadCountries, loadPartners, loadProducts]);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return users;
    return users.filter((u) =>
      [
        u.name,
        u.mobile,
        u.email,
        u.role,
        u.countryName,
        u.stateName,
        u.managerName,
        u.location,
        u.status,
        ...(u.products ?? []).map((p) => `${p.name} ${p.code}`),
      ].some((v) => String(v || "").toLowerCase().includes(query)),
    );
  }, [search, users]);

  const handleAddUser = async (payload) => {
    try {
      setSubmitting(true);
      setSubmitError("");
      await usersApi.createUser(payload);
      setShowAddUser(false);
      await loadUsers();
    } catch (error) {
      setSubmitError(getErrorMessage(error, "Unable to create user."));
      throw error;
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateUser = async (payload) => {
    try {
      setUpdating(true);
      setUpdateError("");
      await usersApi.updateUser(selectedUser.id, payload);
      setShowEditUser(false);
      setSelectedUser(null);
      await loadUsers();
    } catch (error) {
      setUpdateError(getErrorMessage(error, "Unable to update user."));
      throw error;
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteUser = async () => {
    try {
      setDeleting(true);
      setDeleteError("");
      setBannerMessage("");
      await usersApi.deleteUser(selectedUser.id);
      setShowDeleteUser(false);
      setBannerMessage(`${selectedUser.name} has been deactivated.`);
      setSelectedUser(null);
      await loadUsers();
    } catch (error) {
      setDeleteError(getErrorMessage(error, "Unable to deactivate user."));
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleUserStatus = async (user, nextActive) => {
    try {
      setTogglingUserId(user.id);
      setBannerMessage("");
      await usersApi.toggleUserStatus(user.id, nextActive);
      setBannerMessage(
        `${user.name} has been ${nextActive ? "reactivated" : "deactivated"}.`,
      );
      await loadUsers();
    } catch (error) {
      setApiError(getErrorMessage(error, "Unable to update user status."));
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleReassignManager = async (payload) => {
    try {
      setReassigning(true);
      setReassignError("");
      setBannerMessage("");
      const res = await hierarchyApi.reassignManager(payload);
      setShowReassignModal(false);
      setReassignFromId("");
      setBannerMessage(res?.message || "Reporting manager reassigned successfully.");
      await loadUsers();
    } catch (error) {
      setReassignError(getErrorMessage(error, "Unable to reassign manager."));
      throw error;
    } finally {
      setReassigning(false);
    }
  };

  const handleReassignLeads = async (payload) => {
    try {
      setTransferringLeads(true);
      setTransferLeadsError("");
      setBannerMessage("");
      const res = await usersApi.reassignLeads(payload);
      const count = res?.data?.reassignedCount ?? res?.reassignedCount ?? 0;
      setShowTransferLeadsModal(false);
      setBannerMessage(`Successfully transferred ${count} lead(s) to replacement RM.`);
    } catch (error) {
      setTransferLeadsError(getErrorMessage(error, "Unable to transfer leads."));
      throw error;
    } finally {
      setTransferringLeads(false);
    }
  };

  return (
    <>
      <div className="min-h-full">
        <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-r from-[#2575fc] via-[#1a4cb0] to-[#6a11cb] px-5 py-7 text-white shadow-xl shadow-blue-900/10 sm:rounded-[30px] sm:px-6 sm:py-10 md:px-11 md:py-11">
          <div className="absolute -left-20 -top-36 h-[360px] w-[360px] rounded-full bg-cyan-400/30 blur-2xl" />
          <div className="absolute -bottom-32 -right-16 h-[280px] w-[280px] rounded-full bg-white/10" />

          <div className="relative z-10 flex flex-col gap-5 sm:gap-7 xl:flex-row xl:items-center">
            <div className="flex min-w-0 items-start gap-4 sm:gap-5">
              <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-white/30 bg-white/15 text-2xl shadow-inner backdrop-blur-md sm:h-[72px] sm:w-[72px] sm:rounded-[22px] sm:text-3xl">
                <FaStar />
              </div>

              <div className="min-w-0">
                <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl lg:text-[42px]">
                  Users, Roles &amp; Hierarchy
                </h1>
                <p className="mt-2 text-xs text-white/85 sm:mt-4 sm:text-base lg:text-lg">
                  Manage mobile login access, optional email, geography, and reporting hierarchy.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:gap-3 xl:ml-auto">
              <button
                type="button"
                onClick={() => {
                  setTransferLeadsError("");
                  setShowTransferLeadsModal(true);
                }}
                className="relative z-10 flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-bold text-white shadow-lg backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white/20 sm:h-12 sm:rounded-2xl sm:px-5"
              >
                <FaExchangeAlt />
                Transfer RM Leads
              </button>

              <button
                type="button"
                onClick={() => {
                  setReassignError("");
                  setReassignFromId("");
                  setShowReassignModal(true);
                }}
                className="relative z-10 flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-bold text-white shadow-lg backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white/20 sm:h-12 sm:rounded-2xl sm:px-5"
              >
                <FaExchangeAlt />
                Replace Manager
              </button>

              <button
                type="button"
                onClick={() => {
                  setSubmitError("");
                  setShowAddUser(true);
                }}
                className="relative z-10 flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/20 px-5 text-sm font-bold text-white shadow-lg backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white/30 sm:h-12 sm:rounded-2xl sm:px-6 sm:text-base"
              >
                <FaPlus />
                Add User
              </button>
            </div>
          </div>
        </section>

        {bannerMessage && (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm font-semibold text-emerald-700">
            {bannerMessage}
          </div>
        )}

        <section className="mt-7 rounded-[28px] border border-indigo-200/70 bg-white p-4 shadow-[0_20px_55px_rgba(35,52,95,0.09)] sm:p-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-800">System users</h2>
              <p className="mt-1 text-sm text-slate-500">
                {filteredUsers.length} users available
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:justify-end">
              <label className="flex h-11 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 shadow-sm focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100 sm:w-72">
                <FaSearch className="shrink-0 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name, mobile, role, state"
                  className="w-full border-0 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
                />
              </label>

              <label className="flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
                Show Inactive
              </label>
            </div>
          </div>

          {/* Mobile-First Cards (< md) */}
          <div className="mt-5 space-y-3 md:hidden">
            {loading ? (
              <div className="rounded-2xl border border-slate-200 p-8 text-center text-sm font-medium text-slate-500">
                Loading users...
              </div>
            ) : apiError ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
                <p className="text-sm font-semibold text-red-600">{apiError}</p>
                <button
                  type="button"
                  onClick={() => loadUsers()}
                  className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Try Again
                </button>
              </div>
            ) : filteredUsers.length > 0 ? (
              filteredUsers.map((user) => {
                const region = [user.stateName, user.countryName].filter(Boolean).join(", ");
                return (
                  <div
                    key={user.id ?? user.mobile}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-800">{user.name}</p>
                        <p className="mt-0.5 text-xs font-semibold text-indigo-600">{user.mobile}</p>
                        {user.email && (
                          <p className="truncate text-xs text-slate-400">{user.email}</p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <StatusBadge>{user.status || "Active"}</StatusBadge>
                        {user.isLoginLocked && (
                          <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                            Locked
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Role
                        </span>
                        <span className="font-semibold text-slate-700">{user.role}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          State / Region
                        </span>
                        <span className="font-medium text-slate-700">{region || "-"}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Reports To
                        </span>
                        <span className="font-medium text-slate-700">
                          {user.managerName
                            ? `${user.managerName}${user.managerRoleCode ? ` (${user.managerRoleCode.replaceAll("_", " ")})` : ""}`
                            : "—"}
                        </span>
                      </div>
                      {user.products?.length > 0 && (
                        <div className="col-span-2">
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Assigned Products
                          </span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {user.products.map((p) => (
                              <span
                                key={p.id}
                                className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700"
                              >
                                {p.code || p.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUser(user);
                          setUpdateError("");
                          setShowEditUser(true);
                        }}
                        className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-bold text-indigo-700"
                      >
                        <FaEdit />
                        Edit
                      </button>

                      {user.isActive ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUser(user);
                            setDeleteError("");
                            setShowDeleteUser(true);
                          }}
                          className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700"
                        >
                          <FaTrashAlt />
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={togglingUserId === user.id}
                          onClick={() => handleToggleUserStatus(user, true)}
                          className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-700 disabled:opacity-60"
                        >
                          <FaUserCheck />
                          {togglingUserId === user.id ? "Updating..." : "Reactivate"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="rounded-2xl border border-slate-200 p-10 text-center text-sm font-medium text-slate-500">
                {search ? "No users match your search." : "No users found."}
              </div>
            )}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="mt-5 hidden overflow-x-auto rounded-[22px] border border-slate-200 md:block">
            <table className="w-full min-w-[1060px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="bg-gradient-to-r from-indigo-50 to-[#f4f5ff]">
                  {[
                    "USER",
                    "ROLE",
                    "COUNTRY / STATE",
                    "REPORTS TO",
                    "STATUS",
                    "ACTIONS",
                  ].map((heading) => (
                    <th
                      key={heading}
                      className="border-b-2 border-indigo-200 px-5 py-5 text-xs font-black tracking-[0.06em] text-indigo-800"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-16 text-center">
                      <div className="inline-flex items-center gap-3 text-sm font-medium text-slate-500">
                        <span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
                        Loading users...
                      </div>
                    </td>
                  </tr>
                ) : apiError ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-14 text-center">
                      <p className="text-sm font-semibold text-red-600">{apiError}</p>
                      <button
                        type="button"
                        onClick={() => loadUsers()}
                        className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
                      >
                        Try Again
                      </button>
                    </td>
                  </tr>
                ) : filteredUsers.length > 0 ? (
                  filteredUsers.map((user, index) => {
                    const cellClass = `border-b border-slate-200 px-5 py-4 transition group-hover:bg-indigo-50/50 ${
                      index % 2 === 0 ? "bg-white" : "bg-slate-50/60"
                    }`;
                    const region = [user.stateName, user.countryName].filter(Boolean).join(", ");

                    return (
                      <tr key={user.id ?? user.mobile} className="group">
                        <td className={cellClass}>
                          <strong className="block text-sm font-bold text-slate-700">
                            {user.name}
                          </strong>
                          <span className="mt-0.5 block text-xs font-semibold text-indigo-600">
                            {user.mobile}
                          </span>
                          {user.email && (
                            <span className="block text-xs text-slate-400">{user.email}</span>
                          )}
                        </td>

                        <td className={`${cellClass} text-sm font-medium text-slate-700`}>
                          <div>{user.role}</div>
                          {user.products?.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {user.products.map((p) => (
                                <span
                                  key={p.id}
                                  className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700"
                                >
                                  {p.code || p.name}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>

                        <td className={`${cellClass} text-sm text-slate-700`}>
                          <div>{region || "-"}</div>
                          {user.location && (
                            <div className="text-xs text-slate-400">{user.location}</div>
                          )}
                        </td>

                        <td className={`${cellClass} text-sm text-slate-700`}>
                          {user.managerName ? (
                            <div>
                              <span className="font-semibold text-slate-700">{user.managerName}</span>
                              {user.managerRoleCode && (
                                <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                                  {user.managerRoleCode.replaceAll("_", " ")}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        <td className={cellClass}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge>{user.status || "Active"}</StatusBadge>
                            {user.isLoginLocked && (
                              <span
                                title={user.lockedReason || "Locked due to missed punch-out"}
                                className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700"
                              >
                                Locked
                              </span>
                            )}
                          </div>
                        </td>

                        <td className={cellClass}>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedUser(user);
                                setUpdateError("");
                                setShowEditUser(true);
                              }}
                              className="grid h-9 w-9 place-items-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 transition hover:bg-indigo-100"
                              title="Edit user"
                            >
                              <FaEdit />
                            </button>

                            {user.isActive ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedUser(user);
                                  setDeleteError("");
                                  setShowDeleteUser(true);
                                }}
                                className="grid h-9 w-9 place-items-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100"
                                title="Deactivate user"
                              >
                                <FaTrashAlt />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={togglingUserId === user.id}
                                onClick={() => handleToggleUserStatus(user, true)}
                                className="grid h-9 w-9 place-items-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 transition hover:bg-emerald-100 disabled:opacity-60"
                                title="Reactivate user"
                              >
                                <FaUserCheck />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="px-6 py-16 text-center text-sm font-medium text-slate-500">
                      {search ? "No users match your search." : "No users found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-6 grid grid-cols-1 gap-5 pb-8 lg:grid-cols-3">
          {informationCards.map((card) => (
            <article
              key={card.title}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_15px_35px_rgba(35,52,95,0.07)]"
            >
              <h3 className="relative pb-4 text-base font-bold text-slate-800 after:absolute after:bottom-0 after:left-0 after:h-1 after:w-10 after:rounded-full after:bg-gradient-to-r after:from-indigo-600 after:to-cyan-500">
                {card.title}
              </h3>
              <ul className="mt-5 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-600">
                {card.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      </div>

      <UserFormModal
        mode="add"
        open={showAddUser}
        onClose={() => {
          setShowAddUser(false);
          setSubmitError("");
        }}
        onSubmit={handleAddUser}
        submitting={submitting}
        submitError={submitError}
        roles={roles}
        rolesLoading={rolesLoading}
        rolesError={rolesError}
        onRetryRoles={() => loadRoles()}
        countries={countries}
        countriesLoading={countriesLoading}
        partners={partners}
        partnersLoading={partnersLoading}
        products={products}
        productsLoading={productsLoading}
      />

      <UserFormModal
        mode="edit"
        open={showEditUser}
        user={selectedUser}
        onClose={() => {
          if (!updating) {
            setShowEditUser(false);
            setSelectedUser(null);
            setUpdateError("");
          }
        }}
        onSubmit={handleUpdateUser}
        submitting={updating}
        submitError={updateError}
        roles={roles}
        rolesLoading={rolesLoading}
        rolesError={rolesError}
        onRetryRoles={() => loadRoles()}
        countries={countries}
        countriesLoading={countriesLoading}
        partners={partners}
        partnersLoading={partnersLoading}
        products={products}
        productsLoading={productsLoading}
      />

      <DeleteUserModal
        open={showDeleteUser}
        user={selectedUser}
        onClose={() => {
          if (!deleting) {
            setShowDeleteUser(false);
            setSelectedUser(null);
            setDeleteError("");
          }
        }}
        onConfirm={handleDeleteUser}
        deleting={deleting}
        deleteError={deleteError}
      />

      <ReassignManagerModal
        open={showReassignModal}
        users={users}
        initialFromManagerId={reassignFromId}
        onClose={() => {
          if (!reassigning) {
            setShowReassignModal(false);
            setReassignError("");
          }
        }}
        onSubmit={handleReassignManager}
        submitting={reassigning}
        submitError={reassignError}
      />

      <ReassignLeadsModal
        open={showTransferLeadsModal}
        users={users}
        onClose={() => {
          if (!transferringLeads) {
            setShowTransferLeadsModal(false);
            setTransferLeadsError("");
          }
        }}
        onSubmit={handleReassignLeads}
        submitting={transferringLeads}
        submitError={transferLeadsError}
      />
    </>
  );
}
