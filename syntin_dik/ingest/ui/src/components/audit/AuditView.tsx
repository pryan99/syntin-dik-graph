import { useMemo } from "react";
import { useGraphData } from "@state/GraphDataState";

export const AuditView = () => {
  const { summary } = useGraphData();
  const audit = summary?.audit;

  const records = useMemo(() => audit?.records ?? [], [audit]);

  if (!audit || audit.event_count === 0) {
    return (
      <section className="view active">
        <div className="placeholder">
          <p>The audit trail will populate after ingestions run.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="view active">
      <div className="card card--elevated">
        <div className="flex-between">
          <h2>Audit Trail</h2>
          <span className="text-muted">{audit.event_count} events</span>
        </div>
      </div>
      <div className="table-wrapper card card--bordered">
        <table className="table audit-table">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Action</th>
              <th>Metadata</th>
            </tr>
          </thead>
          <tbody>
            {records.map((record, idx) => (
              <tr key={`${record.subject}-${idx}`}>
                <td>{record.subject}</td>
                <td>{record.action}</td>
                <td>
                  <pre>{JSON.stringify(record.metadata || {}, null, 2)}</pre>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
