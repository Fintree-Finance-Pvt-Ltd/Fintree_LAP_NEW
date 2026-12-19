import { createBrowserRouter, Navigate } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';
import { PERMISSIONS } from '../constants/permissions.js';
import ApplicationDetailsPage from '../features/applications/pages/ApplicationDetailsPage.jsx';
import ApplicationsPage from '../features/applications/pages/ApplicationsPage.jsx';
import CreateApplicationPage from '../features/applications/pages/CreateApplicationPage.jsx';
import LoginPage from '../features/auth/pages/LoginPage.jsx';
import DashboardPage from '../features/dashboard/pages/DashboardPage.jsx';
import PlaceholderPage from '../features/dashboard/pages/PlaceholderPage.jsx';
import PermissionRoute from '../guards/PermissionRoute.jsx';
import ProtectedRoute from '../guards/ProtectedRoute.jsx';
import PublicRoute from '../guards/PublicRoute.jsx';

import ChargesReceipts from '../features/rm/pages/ChargesReceipts.jsx';
import CreateLead from '../features/rm/pages/CreateLead.jsx';
import FieldVisits from '../features/rm/pages/FieldVisits.jsx';
import GeoVerification from '../features/rm/pages/GeoVerification.jsx';
import KycDocuments from '../features/rm/pages/KycDocuments.jsx';
import MyLeads from '../features/rm/pages/MyLeads.jsx';
import PaymentManagement from '../features/rm/pages/PaymentManagement.jsx';
import RMDashboard from '../features/rm/pages/RMDashboard.jsx';
import SubmitToBM from '../features/rm/pages/SubmitToBM.jsx';
import RoleDashboardRedirect from '../components/layout/RoleDashboardRedirect.jsx';

import AdminDashboard from '../features/ADMIN/pages/AdminDashboard.jsx';
import RolesAccess from '../features/ADMIN/pages/rolesAccess.jsx';
import Hub from "../features/Hub/pages/Hub.jsx"; //Hub
import Spokes from "../features/Spokes/pages/Spokes.jsx"; //Spokes
import Administration from "../features/ADMIN/pages/Administration.jsx"; //Administration
import AuditTrailPage from "../features/ADMIN/pages/AuditTrailPage.jsx";
import ProductsManagement from "../features/ADMIN/pages/ProductsManagement.jsx";
import HierarchyManagement from "../features/ADMIN/pages/HierarchyManagement.jsx";
import HierarchyManagerDashboard from "../features/ADMIN/pages/HierarchyManagerDashboard.jsx";
import TodaysMapPage from "../features/ADMIN/pages/TodaysMapPage.jsx"; // Today's Map

import PartnersManagement from "../features/Partners/pages/PartnersManagement.jsx"; //Partners

import BmDashboard from '../features/BM/pages/BmDashboard.jsx'
import BMReview from '../features/BM/pages/BMReview.jsx';
import BMApproved from '../features/BM/pages/BmApproved.jsx';
import ChargesApproved from '../features/BM/pages/ChargesApproved.jsx';

import CmPreliminaryCreditScreening from "../features/credit/pages/CmPreliminaryCreditScreening.jsx";
import CreditManagerDashboard from '../features/credit/pages/CreditManagerDashboard.jsx';
import CMApplicationData from "../features/credit/pages/CMApplicationData.jsx";
import CreditMakerProposal from "../features/credit/pages/CreditMakerProposal.jsx";
import CreditCheckerReview from "../features/credit/pages/CreditCheckerReview.jsx";

import ValuationDashboard from "../features/valuation/pages/ValuationDashboard.jsx";
import ValuationPage from "../features/valuation/pages/ValuationPage.jsx";

// Legal Dashboard
import LegalDashboard from "../features/Legal/pages/LegalDashboard.jsx";
import LegalQueue from "../features/Legal/pages/LegalQueue.jsx";

import LmsLoanAccounts from "../features/lms/pages/LmsLoanAccounts.jsx";
import LmsDisbursements from "../features/lms/pages/LmsDisbursements.jsx";
import LmsRepayments from "../features/lms/pages/LmsRepayments.jsx";
import LmsUtrUpload from "../features/lms/pages/LmsUtrUpload.jsx";
import LmsNach from "../features/lms/pages/LmsNach.jsx";

import LmsCollections from "../features/lms/pages/LmsCollections.jsx";


// import BMReviewQueue from '../features/BM/pages/ReviewQueue.jsx';

/*Operations pages */
import OperationsDashboard from '../features/Operation/pages/OperationsDashboard.jsx';
import OpsChecker from "../features/Operation/pages/OpsChecker.jsx";
import OpsMaker from "../features/Operation/pages/OpsMaker.jsx";
// MIS Reports
import MISReports from "../features/applications/pages/MisReports.jsx";
import OPSReview from '../features/Operation/pages/OpsReview.jsx';
import LegalCleared from '../features/Operation/pages/LegalCleared.jsx';
import OpsHead from '../features/Operation/pages/OpsHead.jsx';



import LmsDashboard from "../features/lms/pages/LmsDashboard.jsx";
import LegalApprovedCases from '../features/credit/pages/LegalApprovedCases.jsx';
import AttendancePage from '../features/attendance/pages/AttendancePage.jsx';
import UnlockApprovalsPage from '../features/attendance/pages/UnlockApprovalsPage.jsx';
import LeaveManagementPage from '../features/leaves/pages/LeaveManagementPage.jsx';
import ClaimsManagementPage from '../features/claims/pages/ClaimsManagementPage.jsx';
import TranscribePage from '../features/transcribe/pages/TranscribePage.jsx';

const protectedChildren = [
  { path: '/dashboard', element: <RoleDashboardRedirect /> },
  { path: '/attendance', element: <AttendancePage /> },
  { path: '/unlock-approvals', element: <UnlockApprovalsPage /> },
  { path: '/leave-management', element: <LeaveManagementPage /> },
  { path: '/leaves', element: <LeaveManagementPage /> },
  { path: '/claims', element: <ClaimsManagementPage /> },
  { path: '/claim-management', element: <ClaimsManagementPage /> },
  { path: '/transcribe', element: <TranscribePage /> },
  { path: '/applications', element: <ApplicationsPage /> },
  { path: '/applications/create', element: <CreateApplicationPage /> },

  { path: '/applications/:applicationId', element: <ApplicationDetailsPage /> },

  // RM routes (wired to Sidebar.jsx)
  { path: '/rmDashboard', element: <RMDashboard /> },
  { path: '/adminDashboard', element: <AdminDashboard /> },
  { path: "/admin/partners", element: <PartnersManagement /> },
  { path: "/admin/products", element: <ProductsManagement /> },
  { path: "/admin/hub", element: <Hub /> },
  { path: "/admin/spokes", element: <Spokes /> },
  { path: "/admin/hierarchy", element: <HierarchyManagement /> },
  { path: "/manager-dashboard", element: <HierarchyManagerDashboard /> },
  { path: "/audit", element: <AuditTrailPage /> },
  { path: "/admin/administration", element: <Administration /> },
  { path: "/admin/todays-map", element: <TodaysMapPage /> },
  { path: "/todays-map", element: <TodaysMapPage /> },

  // BM routes (wired to Sidebar.jsx)
  { path: '/bmDashboard', element: <BmDashboard /> },
  { path: '/bmReview', element: <BMReview /> },
  { path: "/bmReview/:applicationId", element: <BMReview />, },
  { path: '/roles-access', element: <RolesAccess /> },
  { path: "/bmApproved", element: <BMApproved />, },
  { path: "/chargesApproved", element: <ChargesApproved />, },

  // Operations routes
  {path: "/operationsDashboard", element: <OperationsDashboard />,},
  {path: "/operations/maker/:applicationId", element: <OpsMaker />,},
  {path: "/operations/checker/:applicationId", element: <OpsChecker />,},
  {
  path : "/operations/legal-cleared",
  element: <LegalCleared/>,
},

  {path: "/operations/head/:applicationId", element: <OpsHead />,},
  {path: "/operations-review", element: <OPSReview />, },

  { path: "/field-visits", element: <FieldVisits /> },
  { path: "/field-visits/:applicationId", element: <FieldVisits /> },
  { path: "/field-visits/:applicationId", element: <FieldVisits /> },

  { path: "/geo-verification", element: <GeoVerification /> },
  { path: "/geo-verification/:applicationId", element: <GeoVerification /> },

  { path: "/geo-verification/:applicationId?", element: <GeoVerification /> },
  // Credit Manager routes

  { path: '/credit-dashboard', element: <CreditManagerDashboard /> },
  { path: '/credit/maker', element: <CreditManagerDashboard /> },
  { path: '/credit/checker', element: <CreditManagerDashboard /> },
  { path: "/cm-screening", element: <CmPreliminaryCreditScreening /> },
  { path: "/cm-screening/:applicationId", element: <CmPreliminaryCreditScreening /> },
  { path: "/cm-application-data", element: <CMApplicationData /> },
  { path: "/cm-application-data/:applicationId", element: <CMApplicationData /> },
  { path: "/credit-maker", element: <CreditMakerProposal /> },
  { path: "/credit-maker/:applicationId", element: <CreditMakerProposal /> },
  { path: "/credit-checker", element: <CreditCheckerReview /> },
  { path: "/credit-checker/:applicationId", element: <CreditCheckerReview /> },
    { path: "/legal-approved-to-credit-maker", element: <LegalApprovedCases /> },


  // Legal Officer route
  { path: "/legal-dashboard", element: <LegalDashboard /> },
  { path: "/legal-queue", element: <LegalQueue /> },


  // valuation 
  { path: "/valuation-dashboard", element: <ValuationDashboard /> },
  { path: "/valuation", element: <ValuationPage /> },
  { path: "/valuation/:applicationId", element: <ValuationPage /> },

  // LMS routes
  { path: "/lms-dashboard", element: <LmsDashboard /> },
{ path: "/lms/loan-accounts", element: <LmsLoanAccounts /> },
{ path: "/lms/disbursements", element: <LmsDisbursements /> },
{ path: "/lms/repayments", element: <LmsRepayments /> },
{ path: "/lms/utr-upload", element: <LmsUtrUpload /> },
{ path: "/lms/nach", element: <LmsNach /> },
// { path: "/lms/soa", element: <LmsSoa /> },
{ path: "/lms/collections", element: <LmsCollections /> },
// { path: "/lms/reports", element: <LmsReports /> },




  { path: '/my-leads', element: <MyLeads /> },
  { path: '/create-lead', element: <CreateLead /> },
  { path: '/create-lead/:applicationId', element: <CreateLead /> },
  { path: '/customer-visit/:applicationId?', element: <FieldVisits /> },
  { path: '/field-visits/:applicationId', element: <FieldVisits /> },
  { path: '/geo-verification/:applicationId?', element: <GeoVerification /> },
  { path: '/kyc-documents/:applicationId?', element: <KycDocuments /> },

  { path: '/charges-receipts', element: <ChargesReceipts /> },
  { path: '/charges-receipts/:applicationId', element: <ChargesReceipts /> },

  { path: '/payment-management', element: <PaymentManagement /> },
  { path: '/payment-management/:applicationId', element: <PaymentManagement /> },

  { path: '/submit-bm/:applicationId?', element: <SubmitToBM /> },

  ...[
    '/applications/:applicationId/applicants',
    '/applications/:applicationId/visits',
    '/applications/:applicationId/geo',
    '/applications/:applicationId/kyc',
    '/applications/:applicationId/documents',
    '/applications/:applicationId/bm-review',
    '/applications/:applicationId/cm-screening',
    '/applications/:applicationId/sanction',
    '/applications/:applicationId/pdd',
    '/applications/:applicationId/disbursement',
    '/credit/maker',
    '/credit/checker',
    '/operations/maker',
    '/operations/head',
    '/operations/checker',
    '/payments/reconciliation',
    '/loan-accounts',
    '/loan-accounts/:lan',
    '/loan-accounts/:lan/schedule',
    '/loan-accounts/:lan/transactions',
    '/loan-accounts/:lan/collections',
    '/loan-accounts/:lan/closure',
    '/users',
    '/roles',
    '/organization',
    '/product-policy',
    '/integrations',
  ].map((path) => ({ path, element: <PlaceholderPage /> }))
];

export const router = createBrowserRouter([
  {
    element: <PublicRoute />,
    children: [{ element: <AuthLayout />, children: [{ path: '/login', element: <LoginPage /> }] }]
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          ...protectedChildren,
          {
            element: <PermissionRoute permission={PERMISSIONS.AUDIT_READ} />,
            children: [{ path: '/secure/audit', element: <PlaceholderPage title="Audit" /> }]
          },
          {
            element: <PermissionRoute permission={PERMISSIONS.REPORTS_READ} />,
            children: [{ path: '/reports', element: <MISReports /> }]
          }
        ]
      }
    ]
  },
  { path: '*', element: <Navigate to="/dashboard" replace /> }
]);
