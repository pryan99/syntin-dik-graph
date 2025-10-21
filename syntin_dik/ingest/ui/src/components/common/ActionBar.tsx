import { useCallback } from "react";
import { useGraphData } from "@state/GraphDataState";
import { useAppState } from "@state/AppState";

export const ActionBar = () => {
  const { populateDemo, resetDemo, refresh } = useGraphData();
  const { showStatus } = useAppState();

  const handle = useCallback(
    async <T,>(
      action: () => Promise<T>,
      pendingMessage: string,
      success: (result: T) => string,
    ) => {
      try {
        showStatus({ type: "info", message: pendingMessage });
        const result = await action();
        showStatus({ type: "success", message: success(result) });
      } catch (error) {
        console.error(error);
        const message = error instanceof Error ? error.message : "Unexpected error";
        showStatus({ type: "error", message });
      }
    },
    [showStatus],
  );

  return (
    <div className="action-bar">
      <button
        type="button"
        className="btn btn--accent"
        onClick={() =>
          handle(
            populateDemo,
            "Populating demo data…",
            (seed) => `Demo dataset loaded (seed ${seed}).`,
          )
        }
      >
        Populate Demo
      </button>
      <button
        type="button"
        className="btn btn--ghost"
        onClick={() =>
          handle(
            resetDemo,
            "Resetting state…",
            () => "State reset complete.",
          )
        }
      >
        Reset
      </button>
      <button
        type="button"
        className="btn btn--primary"
        onClick={() =>
          handle(
            refresh,
            "Refreshing summary…",
            () => "Summary refreshed.",
          )
        }
      >
        Refresh
      </button>
    </div>
  );
};
