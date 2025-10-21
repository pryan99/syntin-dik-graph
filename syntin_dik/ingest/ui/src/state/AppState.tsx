import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  ReactNode,
} from "react";

export type AppView = "tenants" | "graph" | "asset" | "audit";

type StatusMessage = {
  type: "info" | "success" | "error";
  message: string;
};

type AppStateShape = {
  activeView: AppView;
  status: StatusMessage | null;
};

type AppStateAction =
  | { type: "setView"; view: AppView }
  | { type: "setStatus"; status: StatusMessage | null };

const initialState: AppStateShape = {
  activeView: "tenants",
  status: null,
};

const reducer = (state: AppStateShape, action: AppStateAction): AppStateShape => {
  switch (action.type) {
    case "setView":
      return { ...state, activeView: action.view };
    case "setStatus":
      return { ...state, status: action.status };
    default:
      return state;
  }
};

type AppStateContextValue = AppStateShape & {
  setView: (view: AppView) => void;
  showStatus: (status: StatusMessage | null) => void;
};

const AppStateContext = createContext<AppStateContextValue | undefined>(undefined);

export const AppStateProvider = ({ children }: { children: ReactNode }) => {
  const [state, dispatch] = useReducer(reducer, initialState);

  const setView = useCallback((view: AppView) => dispatch({ type: "setView", view }), []);
  const showStatus = useCallback(
    (status: StatusMessage | null) => dispatch({ type: "setStatus", status }),
    [],
  );

  const value = useMemo(
    () => ({
      ...state,
      setView,
      showStatus,
    }),
    [state, setView, showStatus],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export const useAppState = (): AppStateContextValue => {
  const context = useContext(AppStateContext);
  if (!context) {
    throw new Error("useAppState must be used within an AppStateProvider");
  }
  return context;
};
