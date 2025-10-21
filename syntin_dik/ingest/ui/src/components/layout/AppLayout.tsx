import { ReactNode } from "react";

type AppLayoutProps = {
  headerActions?: ReactNode;
  navigation?: ReactNode;
  statusBanner?: ReactNode;
  children: ReactNode;
};

export const AppLayout = ({ headerActions, navigation, statusBanner, children }: AppLayoutProps) => (
  <div className="app-shell">
    <header className="app-header">
      <div>
        <h1>Syntin DIK Explorer</h1>
        <p>Inspect tenant payloads, DIKs, and the anonymized graph.</p>
      </div>
      {headerActions}
    </header>
    {navigation}
    {statusBanner}
    <main className="app-body">{children}</main>
  </div>
);
