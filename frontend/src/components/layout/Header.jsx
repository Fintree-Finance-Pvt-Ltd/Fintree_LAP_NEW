import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate, Link } from "react-router-dom";
import { FaBars, FaKey, FaLockOpen, FaTimes } from "react-icons/fa";
import { FiClock, FiCheckCircle, FiPlayCircle, FiStopCircle, FiLogOut } from "react-icons/fi";

import { authApi } from "../../features/auth/authApi.js";
import { clearCredentials } from "../../features/auth/authSlice.js";
import { attendanceApi } from "../../features/attendance/attendanceApi.js";
import { useAuth } from "../../hooks/useAuth.js";
import { useAttendance } from "../../context/AttendanceContext.jsx";
import { tokenManager } from "../../services/tokenManager.js";
import EndWorkLogoutModal from "../../features/attendance/components/EndWorkLogoutModal.jsx";
import InstallAppButton from "../pwa/InstallAppButton.jsx";
import { useLayout } from "./LayoutContext.jsx";

export default function Header() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { user } = useAuth();
  const { setMobileNavOpen } = useLayout();
  const {
    isWorkStarted,
    attendanceRecord,
    todaySummary,
    setShowStartModal,
    setShowEndModal,
  } = useAttendance();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [pendingUnlockCount, setPendingUnlockCount] = useState(0);

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  const roleCodes = (user?.roles ?? []).map((r) => String(r).toUpperCase());
  const roles = roleCodes.length ? roleCodes.join(", ") : "User";
  const isApprover = roleCodes.some((r) =>
    ["ADMIN", "STATE_HEAD", "CLUSTER_MANAGER", "BM"].includes(r),
  );

  useEffect(() => {
    if (!isApprover || !user?.id) {
      setPendingUnlockCount(0);
      return;
    }

    let cancelled = false;
    const loadCount = async () => {
      try {
        const res = await attendanceApi.getPendingUnlockRequests();
        const list = res?.data?.data ?? res?.data ?? res ?? [];
        if (!cancelled) {
          setPendingUnlockCount(Array.isArray(list) ? list.length : 0);
        }
      } catch {
        // ignore background poll errors
      }
    };

    loadCount();
    const timer = setInterval(loadCount, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isApprover, user?.id]);

  const initials = (user?.name || user?.mobile || user?.email || "U")
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const handleSimpleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);

    try {
      await authApi.logout();
    } catch (error) {
      console.error("Logout API failed:", error);
    } finally {
      dispatch(clearCredentials());
      tokenManager.clear();

      localStorage.removeItem("loginDetails");
      localStorage.removeItem("user");
      if (typeof window !== "undefined") {
        window.sessionStorage?.removeItem("user");
      }

      navigate("/login", { replace: true });
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");

    if (!pwForm.currentPassword || pwForm.currentPassword.length < 8) {
      setPwError("Enter your current password (minimum 8 characters).");
      return;
    }
    if (!pwForm.newPassword || pwForm.newPassword.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }

    try {
      setPwBusy(true);
      const res = await authApi.changePassword(pwForm);
      setPwSuccess(res?.message || "Password updated successfully.");
      setPwForm({ currentPassword: "", newPassword: "" });
      setTimeout(() => {
        setShowChangePassword(false);
        setPwSuccess("");
      }, 1200);
    } catch (err) {
      setPwError(err?.message || "Unable to update password.");
    } finally {
      setPwBusy(false);
    }
  };

  const startTimeStr = attendanceRecord?.startTime
    ? new Date(attendanceRecord.startTime).toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
    : null;

  return (
    <>
      <header className="relative z-50 flex min-h-14 w-full flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-4 py-2 antialiased sm:min-h-16 md:px-7">
        <div className="flex min-w-0 shrink items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            aria-label="Open menu"
            className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileNavOpen(true)}
          >
            <FaBars />
          </button>

          <div className="min-w-0 lg:hidden">
            <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900">
              Fintree LAP
            </h1>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <InstallAppButton className="px-2.5 py-1.5 sm:px-3" />

          {isApprover && pendingUnlockCount > 0 && (
            <Link
              to="/unlock-approvals"
              className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
              title="Pending unlock approval requests"
            >
              <FaLockOpen className="h-3 w-3 text-amber-600" />
              <span>{pendingUnlockCount}</span>
              <span className="hidden sm:inline">Unlock</span>
            </Link>
          )}

          {isWorkStarted ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 lg:flex">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <FiClock className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  Working {startTimeStr ? `(${startTimeStr})` : ""}
                  {todaySummary?.sessionCount > 1 ? ` · #${todaySummary.sessionCount}` : ""}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowEndModal(true)}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 sm:px-3"
                title="Punch Out current session (you can punch in again later today)"
              >
                <FiStopCircle className="h-3.5 w-3.5 text-amber-600" />
                <span className="hidden sm:inline">Punch Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {todaySummary?.completedSessionCount > 0 && (
                <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 md:flex">
                  <FiCheckCircle className="h-3.5 w-3.5 text-emerald-600" />
                  <span>
                    {todaySummary.completedSessionCount} shift{todaySummary.completedSessionCount > 1 ? "s" : ""} · {todaySummary.totalHours}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowStartModal(true)}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2563eb] px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1d4ed8] active:scale-95 sm:px-3.5"
              >
                <FiPlayCircle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {todaySummary?.completedSessionCount > 0 ? "Punch In Again" : "Start Work"}
                </span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setPwError("");
              setPwSuccess("");
              setShowChangePassword(true);
            }}
            title="Click to change password"
            className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition hover:bg-slate-50 sm:px-2"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-600">
              {initials}
            </div>

            <div className="hidden text-left sm:block">
              <div className="text-[13px] font-semibold leading-tight text-slate-900">
                {user?.name || "User"}
              </div>
              <div className="text-[11px] font-normal leading-tight text-slate-500">
                {roles.split(",")[0]}
              </div>
            </div>
          </button>

          <div className="hidden h-5 w-px bg-slate-200 md:block" />

          <button
            type="button"
            onClick={handleSimpleLogout}
            disabled={isLoggingOut}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
            title="Sign out of your session"
          >
            <FiLogOut className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden sm:inline">
              {isLoggingOut ? "Signing out..." : "Logout"}
            </span>
          </button>
        </div>
      </header>

      <EndWorkLogoutModal onDirectLogout={handleSimpleLogout} />

      {showChangePassword && (
        <div className="fixed inset-0 z-[150] flex items-end justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FaKey className="text-indigo-600" />
                <h3 className="text-lg font-bold text-slate-800">Change Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowChangePassword(false)}
                className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200"
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-4">
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                <span>Current Password</span>
                <input
                  type="password"
                  value={pwForm.currentPassword}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, currentPassword: e.target.value })
                  }
                  placeholder="Enter current password"
                  className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-indigo-500 focus:bg-white"
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                <span>New Password (min 8 chars)</span>
                <input
                  type="password"
                  value={pwForm.newPassword}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, newPassword: e.target.value })
                  }
                  placeholder="Enter new password"
                  className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-indigo-500 focus:bg-white"
                />
              </label>

              {pwError && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
                  {pwError}
                </p>
              )}
              {pwSuccess && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                  {pwSuccess}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePassword(false)}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="h-10 rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-60"
                >
                  {pwBusy ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
