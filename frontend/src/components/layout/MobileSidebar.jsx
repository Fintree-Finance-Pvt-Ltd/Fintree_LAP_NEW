import { useEffect } from "react";
import { FaTimes } from "react-icons/fa";
import { SidebarBrandHeader, SidebarNavLinks } from "./Sidebar.jsx";
import { useLayout } from "./LayoutContext.jsx";

export default function MobileSidebar() {
  const { mobileNavOpen, setMobileNavOpen } = useLayout();

  useEffect(() => {
    if (!mobileNavOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileNavOpen, setMobileNavOpen]);

  return (
    <div
      className={`fixed inset-0 z-[80] lg:hidden ${mobileNavOpen ? "pointer-events-auto" : "pointer-events-none"}`}
      aria-hidden={!mobileNavOpen}
    >
      <button
        type="button"
        aria-label="Close menu"
        className={`absolute inset-0 bg-slate-950/60 transition-opacity duration-200 ${
          mobileNavOpen ? "opacity-100" : "opacity-0"
        }`}
        onClick={() => setMobileNavOpen(false)}
      />

      <aside
        className={`sidebar-scroll absolute inset-y-0 left-0 flex h-full w-[min(19rem,86vw)] flex-col overflow-y-auto border-r border-slate-800/80 bg-[#0f172a] p-4 text-slate-300 shadow-2xl transition-transform duration-200 ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <SidebarBrandHeader />
          </div>
          <button
            type="button"
            aria-label="Close menu"
            className="mt-1 rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
            onClick={() => setMobileNavOpen(false)}
          >
            <FaTimes />
          </button>
        </div>

        <SidebarNavLinks onNavigate={() => setMobileNavOpen(false)} />
      </aside>
    </div>
  );
}
