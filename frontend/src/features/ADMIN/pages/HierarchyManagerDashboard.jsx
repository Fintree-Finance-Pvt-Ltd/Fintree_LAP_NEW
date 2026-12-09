import ManagerOverviewDashboard from "../../dashboard/components/ManagerOverviewDashboard.jsx";
import { useAuth } from "../../../hooks/useAuth.js";

export default function HierarchyManagerDashboard() {
  const { user } = useAuth();
  const roles = (user?.roles ?? []).map((r) => String(r).toUpperCase());
  const isStateHead = roles.includes("STATE_HEAD");

  return (
    <ManagerOverviewDashboard
      title={isStateHead ? "State Head Dashboard" : "Cluster Manager Dashboard"}
      subtitle={
        isStateHead
          ? "State-wide clusters, direct BMs, RM attendance & pipeline"
          : "Cluster BMs, RM attendance & pipeline overview"
      }
    />
  );
}
