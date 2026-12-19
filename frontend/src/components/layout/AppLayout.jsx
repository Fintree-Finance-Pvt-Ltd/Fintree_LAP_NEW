import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { Outlet, useLocation } from "react-router-dom";
import { FiClock, FiPlayCircle } from "react-icons/fi";

import Sidebar from "./Sidebar.jsx";
import HeaderContainer from "./HeaderContainer.jsx";
import MobileSidebar from "./MobileSidebar.jsx";
import { LayoutContext } from "./LayoutContext.jsx";
import StartWorkModal from "../../features/attendance/components/StartWorkModal.jsx";
import FirstLoginSelfieModal from "../../features/auth/components/FirstLoginSelfieModal.jsx";
import { authApi } from "../../features/auth/authApi.js";
import { updateUserSelfie } from "../../features/auth/authSlice.js";
import { useAuth } from "../../hooks/useAuth.js";
import { useAttendance } from "../../context/AttendanceContext.jsx";

const RM_WORK_PREFIXES = [
  "/rmDashboard",
  "/my-leads",
  "/create-lead",
  "/customer-visit",
  "/field-visits",
  "/geo-verification",
  "/kyc-documents",
  "/submit-bm",
  "/charges-receipts",
  "/payment-management",
  "/applications",
];

export default function AppLayout() {
  const dispatch = useDispatch();
  const { user, isAuthenticated } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (!isAuthenticated || !user?.id || user?.selfieUrl) {
      setProfileChecked(true);
      return;
    }

    let cancelled = false;
    authApi
      .profile()
      .then((res) => {
        if (cancelled) return;
        const prof = res?.data?.data ?? res?.data ?? res;
        if (prof?.selfieUrl) {
          dispatch(
            updateUserSelfie({
              selfieUrl: prof.selfieUrl,
              selfieCapturedAt: prof.selfieCapturedAt,
            }),
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setProfileChecked(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.id, user?.selfieUrl, dispatch]);
  const {
    isRmUser,
    isWorkStarted,
    todaySummary,
    statusLoading,
    setShowStartModal,
  } = useAttendance();

  const isRmWorkRoute = RM_WORK_PREFIXES.some((prefix) =>
    location.pathname.startsWith(prefix),
  );
  const isBlockedForRm =
    isRmUser &&
    isRmWorkRoute &&
    !statusLoading &&
    !isWorkStarted;
  const completedTodayCount = todaySummary?.completedSessionCount || 0;

  return (
    <LayoutContext.Provider value={{ mobileNavOpen, setMobileNavOpen }}>
      <div className="flex h-[100dvh] overflow-hidden bg-[#f8fafc]">
        <Sidebar />
        <MobileSidebar />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="shrink-0">
            <HeaderContainer />
          </div>

          <div className="app-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-7">
            <div className="mx-auto w-full min-w-0 max-w-[1800px]">
              {isBlockedForRm ? (
                <div className="mx-auto mt-10 max-w-xl rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-lg">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                    {completedTodayCount > 0 ? <FiPlayCircle className="h-8 w-8" /> : <FiClock className="h-8 w-8" />}
                  </div>
                  <h2 className="mt-4 text-2xl font-extrabold text-slate-800">
                    {completedTodayCount > 0
                      ? "Session Paused — Punch In to Resume"
                      : "Punch-In Required Before Starting Work"}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    {completedTodayCount > 0
                      ? `You completed ${completedTodayCount} shift${completedTodayCount > 1 ? "s" : ""} today (${todaySummary?.totalHours || "0m"}). Punch in to start session #${completedTodayCount + 1} before creating leads or logging visits.`
                      : "As a Relationship Manager, you must punch in (Start Work) with GPS attendance before creating leads, logging visits, or submitting cases."}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowStartModal(true)}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-md transition hover:bg-blue-500"
                  >
                    <FiPlayCircle className="h-4 w-4" />
                    {completedTodayCount > 0
                      ? `Punch In (Session #${completedTodayCount + 1})`
                      : "Punch In (Start Work)"}
                  </button>
                </div>
              ) : (
                <Outlet />
              )}
            </div>
          </div>
        </main>

        <StartWorkModal />

        <FirstLoginSelfieModal
          open={Boolean(isAuthenticated && user?.id && profileChecked && !user?.selfieUrl)}
          userName={user?.name}
        />
      </div>
    </LayoutContext.Provider>
  );
}
