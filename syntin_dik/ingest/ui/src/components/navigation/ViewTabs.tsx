import { useCallback } from "react";
import { AppView, useAppState } from "@state/AppState";

const VIEWS: { id: AppView; label: string }[] = [
  { id: "tenants", label: "Tenants" },
  { id: "graph", label: "Graph" },
  { id: "asset", label: "Linked Asset" },
  { id: "audit", label: "Audit" },
];

export const ViewTabs = () => {
  const { activeView, setView } = useAppState();

  const handleClick = useCallback(
    (view: AppView) => {
      setView(view);
    },
    [setView],
  );

  return (
    <nav className="tabs" aria-label="Primary">
      {VIEWS.map((view) => (
        <button
          key={view.id}
          type="button"
          className={`tab ${view.id === activeView ? "is-active" : ""}`}
          onClick={() => handleClick(view.id)}
        >
          {view.label}
        </button>
      ))}
    </nav>
  );
};
