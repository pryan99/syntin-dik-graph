import { ReactNode } from "react";
import { AppStateProvider } from "./AppState";
import { GraphDataProvider } from "./GraphDataState";

export const AppProviders = ({ children }: { children: ReactNode }) => (
  <AppStateProvider>
    <GraphDataProvider>{children}</GraphDataProvider>
  </AppStateProvider>
);
