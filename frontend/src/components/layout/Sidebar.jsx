import { NavLink, useLocation } from "react-router-dom";
import {
  FaBriefcase,
  FaFileAlt,
  FaUserPlus,
  FaMapMarkerAlt,
  FaFolderOpen,
  FaReceipt,
  FaCreditCard,
  FaPaperPlane,
  FaHome,
  FaPlayCircle,
  FaRoute,
  FaUsers,
  FaSlidersH,
  FaShieldAlt,
  FaLink,
  FaFolder,
  FaChartBar,
  FaHistory,
  FaBalanceScale,
  FaFileContract,
  FaSearch,
  FaQuestionCircle,
  FaClipboardList,
  FaRupeeSign,
  FaUniversity,
  FaHandshake,
  FaBoxOpen,
  FaBuilding,
  FaSitemap,
  FaTachometerAlt,
  FaClock,
  FaCalendarCheck,
  FaFileInvoiceDollar,
  FaLockOpen,
  FaMicrophone,
} from "react-icons/fa";
import { Building2 } from "lucide-react";
import { PERMISSIONS } from "../../constants/permissions.js";
import { useAuth } from "../../hooks/useAuth";
import { usePermissions } from "../../hooks/usePermissions.js";

const rolesConfig = {
  RM: [
    {
      category: "PRIMARY",
      items: [{ to: "/rmDashboard", label: "My Work", Icon: FaBriefcase }],
    },
    {
      category: "MODULES",
      items: [
        { to: "/my-leads", label: "My Leads", Icon: FaFileAlt },
        { to: "/create-lead", label: "Create Lead", Icon: FaUserPlus },
        {
          to: "/customer-visit",
          label: "Customer / Business Visit",
          Icon: FaBriefcase,
        },
        {
          to: "/geo-verification",
          label: "Geo Verification",
          Icon: FaMapMarkerAlt,
        },
        { to: "/kyc-documents", label: "KYC & Documents", Icon: FaFolderOpen },
        { to: "/submit-bm", label: "Submit to BM", Icon: FaPaperPlane },
      ],
    },
  ],


  ADMIN: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/adminDashboard",
          label: "My Work",
          Icon: FaBriefcase,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        {
          to: "/admin/todays-map",
          label: "Today's Map",
          Icon: FaMapMarkerAlt,
        },
        {
          to: "/admin/administration",
          label: "Administration",
          Icon: FaSlidersH,
        },
        {
          to: "/roles-access?tab=users",
          label: "Users",
          Icon: FaUsers,
          tab: "users",
        },
        {
          to: "/roles-access?tab=permissions",
          label: "Permissions",
          Icon: FaShieldAlt,
          tab: "permissions",
        },
        {
          to: "/admin/partners",
          label: "Partners",
          Icon: FaHandshake,
        },
        {
          to: "/admin/products",
          label: "Products",
          Icon: FaBoxOpen,
        },
        {
          to: "/admin/hub",
          label: "Hub",
          Icon: FaBuilding,
        },
        {
          to: "/admin/hierarchy",
          label: "Sales Hierarchy",
          Icon: FaSitemap,
        },
        {
          to: "/bmReview",
          label: "BM Review & Partners",
          Icon: FaShieldAlt,
        },
        {
          to: "/bmApproved",
          label: "Sent to Partners",
          Icon: FaHandshake,
        },
        {
          to: "/unlock-approvals",
          label: "Unlock Approvals",
          Icon: FaLockOpen,
        },
        {
          to: "/audit",
          label: "Audit Trail",
          Icon: FaHistory,
        },
        {
          to: "/payment-management",
          label: "Payment Management",
          Icon: FaCreditCard,
        },
      ],
    },
  ],

  STATE_HEAD: [
    {
      category: "PRIMARY",
      items: [{ to: "/manager-dashboard", label: "My Work", Icon: FaBriefcase }],
    },
    {
      category: "MODULES",
      items: [
        { to: "/admin/hierarchy", label: "My Team & Hierarchy", Icon: FaSitemap },
        { to: "/my-leads", label: "Team Leads", Icon: FaFileAlt },
        { to: "/bmReview", label: "BM Review & Partners", Icon: FaBriefcase },
        { to: "/bmApproved", label: "Sent to Partners", Icon: FaHandshake },
        { to: "/unlock-approvals", label: "Unlock Approvals", Icon: FaLockOpen },
        { to: "/audit", label: "Audit Trail", Icon: FaHistory },
      ],
    },
  ],

  CLUSTER_MANAGER: [
    {
      category: "PRIMARY",
      items: [{ to: "/manager-dashboard", label: "My Work", Icon: FaBriefcase }],
    },
    {
      category: "MODULES",
      items: [
        { to: "/admin/hierarchy", label: "My Team & Hierarchy", Icon: FaSitemap },
        { to: "/my-leads", label: "Cluster Leads", Icon: FaFileAlt },
        { to: "/bmReview", label: "BM Review & Partners", Icon: FaBriefcase },
        { to: "/bmApproved", label: "Sent to Partners", Icon: FaHandshake },
        { to: "/unlock-approvals", label: "Unlock Approvals", Icon: FaLockOpen },
        { to: "/audit", label: "Audit Trail", Icon: FaHistory },
      ],
    },
  ],

  BM: [
    {
      category: "PRIMARY",
      items: [{ to: "/bmDashboard", label: "My Work", Icon: FaBriefcase }],
    },

    {
      category: "MODULES",
      items: [
        { to: "/bmReview", label: "BM Review & Partners", Icon: FaShieldAlt },
        { to: "/bmApproved", label: "Sent to Partners", Icon: FaHandshake },
        { to: "/my-leads", label: "Team Leads", Icon: FaFileAlt },
        { to: "/create-lead", label: "Create Lead", Icon: FaUserPlus },
        { to: "/customer-visit", label: "Field Visits", Icon: FaMapMarkerAlt },
        { to: "/kyc-documents", label: "KYC & Documents", Icon: FaFolderOpen },
        { to: "/unlock-approvals", label: "Unlock Approvals", Icon: FaLockOpen },
      ],
    },
  ],


  // Legal
  LEGAL: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/legal-dashboard",
          label: "Legal Dashboard",
          Icon: FaChartBar,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        {
          to: "/legal-queue",
          label: "Legal Queue",
          Icon: FaBalanceScale,
        },
        {
          to: "/kyc-documents",
          label: "KYC & Documents",
          Icon: FaFolderOpen
        },
      ],
    },

  ],
  CM: [
    {
      category: "PRIMARY",
      items: [

        {
          to: "/credit-dashboard",
          label: "Credit Dashboard",
          Icon: FaChartBar,
        },


      ],
    },
    {
      category: "MODULES",
      items: [

        {
          to: "/cm-screening",
          label: "CM Screening",
          Icon: FaShieldAlt,
        },
        {
          to: "/cm-application-data",
          label: "Application Data",
          Icon: FaFolderOpen,
        },
        {
          to: "/cm-screening",
          label: "Credit Screening",
          Icon: FaShieldAlt,
        },

        {
          to: "/kyc-documents",
          label: "KYC & Documents",
          Icon: FaFolderOpen
        },
      ],
    },
  ],

  CREDIT_MAKER: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/credit-dashboard",
          label: "Credit Dashboard",
          Icon: FaShieldAlt,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        {
          to: "/cm-application-data",
          label: "Application Data",
          Icon: FaFolderOpen,
        },

        {
          to: "/credit-maker",
          label: "Underwriting Proposal",
          Icon: FaFileAlt,
        },
        {
          to: "/legal-approved-to-credit-maker",
          label: "Legal Approved Cases",
          Icon: FaFileAlt,
        },

        {
          to: "/kyc-documents",
          label: "KYC & Documents",
          Icon: FaFolderOpen
        },
      ]
    },
  ],

  CREDIT_CHECKER: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/credit-dashboard",
          label: "Credit Dashboard",
          Icon: FaChartBar,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        {
          to: "/credit-checker",
          label: "Checker Review",
          Icon: FaFileAlt,
        },
        {
          to: "/kyc-documents",
          label: "KYC & Documents",
          Icon: FaFolderOpen,
        },
      ],
    },
  ],

  VALUATION: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/valuation-dashboard",
          label: "Valuation Dashboard",
          Icon: FaBriefcase,
        },
      ],
    },
    {
      category: "MODULES",
      items: [

        {
          to: "/valuation",
          label: "Comparable Analysis",
          Icon: FaRoute,
        },

        {
          to: "/field-visits",
          label: "Visit Photo Upload",
          Icon: FaFolderOpen,
        },
        {
          to: "/geo-verification",
          label: "Geo Verification",
          Icon: FaMapMarkerAlt,
        },


        {
          to: "/kyc-documents",
          label: "KYC & Documents",
          Icon: FaFolderOpen
        },

        {
          to: "/payment-management",
          label: "Payment Management",
          Icon: FaCreditCard,
        },



      ],
    },
  ],


  OPS_MAKER: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/operationsDashboard",
          label: "Operations Dashboard",
          Icon: FaBriefcase,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        {
          to: "/operations-review",
          label: "review",
          Icon: FaFolderOpen,
        },
        {
          to: "/operations/maker/:applicationId",
          label: "Ops Maker",
          Icon: FaShieldAlt,
        },
        {
          to: "/operations/legal-cleared",
          label: "Legal Cleared",
          Icon: FaFileAlt,
        },

      ],
    },
  ],


  OPS_HEAD: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/operationsDashboard",
          label: "Operations Dashboard",
          Icon: FaBriefcase,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        {
          to: "/operations-review",
          label: "review",
          Icon: FaFolderOpen,
        },
        {
          to: "/operations/head",
          label: "Ops Head",
          Icon: FaShieldAlt,
        },

      ],
    },
  ],
  OPS_CHECKER: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/operationsDashboard",
          label: "Operations Dashboard",
          Icon: FaBriefcase,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        {
          to: "/operations-review",
          label: "review",
          Icon: FaFolderOpen,
        },
        {
          to: "/operations/checker/:applicationId",
          label: "Ops Checker",
          Icon: FaShieldAlt,
        },
        {
          to: "/operations-review",
          label: "review",
          Icon: FaFolderOpen,
        },
      ],
    },

  ],

  LMS: [
    {
      category: "PRIMARY",
      items: [
        {
          to: "/lms-dashboard",
          label: "LMS Dashboard",
          Icon: FaChartBar,
        },
      ],
    },
    {
      category: "MODULES",
      items: [
        { to: "/lms/loan-accounts", label: "Loan Accounts", Icon: FaUniversity },
        { to: "/lms/disbursements", label: "Disbursements", Icon: FaRupeeSign },
        { to: "/lms/repayments", label: "Repayments", Icon: FaReceipt },
        { to: "/lms/utr-upload", label: "UTR Upload", Icon: FaClipboardList },
        { to: "/lms/nach", label: "NACH / eNACH", Icon: FaFileContract },
        { to: "/lms/soa", label: "Statement of Account", Icon: FaFileAlt },
        { to: "/lms/collections", label: "Collections", Icon: FaUsers },

      ],
    },
  ],

  COMMON: [
    {
      category: "ATTENDANCE",
      items: [
        {
          to: "/attendance",
          label: "Attendance",
          Icon: FaClock,
        },
        {
          to: "/leave-management",
          label: "Leave Management",
          Icon: FaCalendarCheck,
        },
      ],
    },
    {
      category: "CLAIMS",
      items: [
        {
          to: "/claims",
          label: "Claim & Expenses",
          Icon: FaFileInvoiceDollar,
        },
      ],
    },
    {
      category: "REFERENCE",
      items: [
        {
          to: "/reports",
          label: "MIS & Reports",
          Icon: FaChartBar,
          permission: PERMISSIONS.REPORTS_READ,
        },
      ],
    },
    {
      category: "TOOLS",
      items: [
        {
          to: "/transcribe",
          label: "Transcribe Audio",
          Icon: FaMicrophone,
        },
      ],
    },
  ],

}


const groupOrder = [
  "PRIMARY",
  "ATTENDANCE",
  "CLAIMS",
  "MODULES",
  "TOOLS",
  "REFERENCE",
  "LEGAL_PAYMENT_MODULES",
  "ADMINISTRATION",
  "OPERATIONS",
  "FINANCE",
];


function normalizeRoles(user) {
  const roles = user?.roles ?? user?.role;
  if (!roles) return [];
  return (Array.isArray(roles) ? roles : [roles])
    .map((role) => String(role?.code || role?.name || role?.role || role).toUpperCase())
    .filter(Boolean);
}

export function useSidebarNav() {
  const { user } = useAuth();
  const { can } = usePermissions();
  const location = useLocation();
  const roles = normalizeRoles(user);
  const currentRoleAccessTab =
    new URLSearchParams(location.search).get("tab") || "users";

  const allowedGroups = groupOrder
    .map((category) => {
      const collected = [];
      const seenTo = new Set();

      const roleKeysInOrder = [
        "RM",
        "BM",
        "CLUSTER_MANAGER",
        "STATE_HEAD",
        "ADMIN",
        "CM",
        "CREDIT_MAKER",
        "CREDIT_CHECKER",
        "VALUATION",
        "LEGAL",
        "OPS_CHECKER",
        "OPS_HEAD",
        "OPS_MAKER",
        "LMS",
        "COMMON",
        "LEGALCLEARED",
      ];
      for (const roleKey of roleKeysInOrder) {
        if (roleKey !== "COMMON" && !roles.includes(roleKey)) {
          continue;
        }
        const roleGroups = rolesConfig[roleKey] || [];
        const group = roleGroups.find((g) => g.category === category);
        if (!group) continue;

        for (const item of group.items) {
          if (item.permission && !can(item.permission)) continue;
          if (seenTo.has(item.to)) continue;
          seenTo.add(item.to);
          collected.push(item);
        }
      }

      if (!collected.length) return null;
      return { category, items: collected };
    })
    .filter(Boolean);

  return { allowedGroups, location, currentRoleAccessTab };
}

export function SidebarNavLinks({ onNavigate }) {
  const { allowedGroups, location, currentRoleAccessTab } = useSidebarNav();

  return (
    <nav className="flex-1 space-y-5">
      {allowedGroups.map((group) => (
        <div key={group.category} className="space-y-1">
          <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {group.displayCategory || group.category}
          </div>

          {group.items.map(({ to, label, Icon, tab }) => (
            <NavLink
              key={to}
              to={to}
              onClick={onNavigate}
              className={({ isActive }) => {
                const roleAccessActive =
                  tab &&
                  location.pathname === "/roles-access" &&
                  currentRoleAccessTab === tab;

                const itemIsActive = tab ? roleAccessActive : isActive;

                return `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors duration-150 ${
                  itemIsActive
                    ? "bg-[#2563eb] font-semibold text-white shadow-sm"
                    : "text-slate-300/90 hover:bg-white/[0.06] hover:text-white"
                }`;
              }}
            >
              {({ isActive }) => {
                const roleAccessActive =
                  tab &&
                  location.pathname === "/roles-access" &&
                  currentRoleAccessTab === tab;
                const itemIsActive = tab ? roleAccessActive : isActive;
                return (
                  <>
                    <Icon
                      className={`shrink-0 text-[15px] ${
                        itemIsActive ? "text-white" : "text-slate-400"
                      }`}
                    />
                    <span className="truncate">{label}</span>
                  </>
                );
              }}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function SidebarBrandHeader() {
  const { user } = useAuth();
  const roles = normalizeRoles(user);
  const primaryRole = roles[0] ? roles[0].replace(/_/g, " ") : "User";
  const displayName = user?.name || user?.fullName || "Workspace";

  return (
    <div className="mb-6 flex items-center gap-3 px-1">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563eb] text-white shadow-sm">
        <Building2 className="h-[18px] w-[18px]" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-[15px] font-bold tracking-tight text-white">
          Fintree LAP
        </div>
        <div className="truncate text-[11px] font-medium text-slate-400">
          {displayName} - {primaryRole}
        </div>
      </div>
    </div>
  );
}

export default function Sidebar() {
  return (
    <aside className="sidebar-scroll hidden h-screen w-60 shrink-0 select-none flex-col overflow-y-auto border-r border-slate-800/80 bg-[#0f172a] p-4 text-slate-300 lg:flex lg:w-64">
      <SidebarBrandHeader />
      <SidebarNavLinks />
    </aside>
  );
}
