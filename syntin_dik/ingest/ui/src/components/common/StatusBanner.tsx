import { useAppState } from "@state/AppState";

export const StatusBanner = () => {
  const { status } = useAppState();

  if (!status) {
    return <section className="status-banner" role="status" aria-live="polite" />;
  }

  return (
    <section className={`status-banner ${status.type} visible`} role="status" aria-live="polite">
      {status.message}
    </section>
  );
};
