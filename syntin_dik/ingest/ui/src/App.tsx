import { useEffect } from "react";
import { AppLayout } from "@components/layout/AppLayout";
import { ActionBar } from "@components/common/ActionBar";
import { StatusBanner } from "@components/common/StatusBanner";
import { ViewTabs } from "@components/navigation/ViewTabs";
import { TenantView } from "@components/tenants/TenantView";
import { GraphView } from "@components/graph/GraphView";
import { AssetView } from "@components/assets/AssetView";
import { AuditView } from "@components/audit/AuditView";
import { AppProviders } from "@state/AppProviders";
import { useAppState, AppView } from "@state/AppState";
import { useGraphData } from "@state/GraphDataState";

const viewMap: Record<AppView, () => JSX.Element> = {
  tenants: TenantView,
  graph: GraphView,
  asset: AssetView,
  audit: AuditView,
};

const AppContent = () => {
  const { activeView, showStatus } = useAppState();
  const { error } = useGraphData();
  const ActiveView = viewMap[activeView];

  useEffect(() => {
    if (error) {
      showStatus({ type: "error", message: error });
    }
  }, [error, showStatus]);
  return (
    <AppLayout
      headerActions={<ActionBar />}
      statusBanner={<StatusBanner />}
      navigation={<ViewTabs />}
    >
      <ActiveView />
    </AppLayout>
  );
};

export const App = () => (
  <AppProviders>
    <AppContent />
  </AppProviders>
);
