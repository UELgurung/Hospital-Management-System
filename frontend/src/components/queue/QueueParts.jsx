import { StatusBadge } from '../common/Table.jsx';

export const patientName = (t) => t?.patientId?.userId?.name || 'Patient';
export const doctorName = (t) => t?.doctorId?.userId?.name || 'Doctor';

export function waitText(minutes) {
  if (minutes == null) return '—';
  if (minutes <= 0) return 'Next up';
  if (minutes < 60) return `~${minutes} min`;
  return `~${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function TokenLabel({ token, large = false }) {
  return (
    <span className={`token-label${large ? ' token-label--lg' : ''} token-label--${token.priority || 'normal'}`}>
      {token.tokenLabel}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  if (!priority || priority === 'normal') return null;
  return <StatusBadge status={priority === 'emergency' ? 'critical' : 'urgent'} />;
}

/**
 * Doctor/admin desk buttons for one token. `run(promiseFactory, successText)` is
 * supplied by the page so busy state + toasts stay in one place.
 */
export function TokenActions({ token, api, run, busy, compact = true }) {
  const size = compact ? 'btn btn--sm' : 'btn';
  const id = token._id;
  const btn = (label, cls, fn, msg) => (
    <button key={label} type="button" className={`${size} ${cls}`} disabled={busy} onClick={() => run(fn, msg)}>
      {label}
    </button>
  );

  switch (token.status) {
    case 'waiting':
      return (
        <div className="row-actions">
          {btn('Call', 'btn--primary', () => api.call(id), `Called ${token.tokenLabel}`)}
          {btn('Cancel', 'btn--danger', () => api.cancel(id), `Cancelled ${token.tokenLabel}`)}
        </div>
      );
    case 'called':
      return (
        <div className="row-actions">
          {btn('Start', 'btn--primary', () => api.start(id), `Started ${token.tokenLabel}`)}
          {btn('Recall', '', () => api.recall(id), `Called ${token.tokenLabel} again`)}
          {btn('No-show', 'btn--danger', () => api.skip(id), `${token.tokenLabel} skipped`)}
        </div>
      );
    case 'in_consultation':
      return (
        <div className="row-actions">
          {btn('Complete', 'btn--success', () => api.complete(id), `${token.tokenLabel} completed`)}
        </div>
      );
    case 'skipped':
      return (
        <div className="row-actions">
          {btn('Re-queue', '', () => api.requeue(id), `${token.tokenLabel} back in the queue`)}
        </div>
      );
    default:
      return <span className="muted">—</span>;
  }
}

/** One doctor's live state on the board. */
export function BoardCard({ row, action }) {
  return (
    <div className="card queue-card">
      <div className="queue-card__head">
        <div>
          <h3>Dr. {row.doctorName}</h3>
          <p className="muted">{[row.department, row.specialization].filter(Boolean).join(' · ')}</p>
        </div>
        {action}
      </div>

      <div className="now-serving">
        <span className="now-serving__caption">Now serving</span>
        {row.nowServing ? (
          <>
            <strong className="now-serving__token">{row.nowServing.tokenLabel}</strong>
            <span className="muted">{row.nowServing.room || (row.nowServing.status === 'called' ? 'Called' : 'In consultation')}</span>
          </>
        ) : (
          <strong className="now-serving__token now-serving__token--idle">—</strong>
        )}
      </div>

      <div className="queue-card__meta">
        <div><span className="muted">Waiting</span><strong>{row.waitingCount}</strong></div>
        <div><span className="muted">Done</span><strong>{row.completedCount}</strong></div>
        <div><span className="muted">Est. wait</span><strong>{row.waitingCount ? waitText(row.estimatedWaitMinutes) : '—'}</strong></div>
      </div>

      {row.next.length > 0 && (
        <p className="queue-card__next">
          <span className="muted">Next: </span>
          {row.next.map((n) => (
            <span key={n.tokenLabel} className={`token-chip token-chip--${n.priority}`}>{n.tokenLabel}</span>
          ))}
        </p>
      )}
    </div>
  );
}
