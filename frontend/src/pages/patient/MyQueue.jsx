import { useCallback, useState } from 'react';
import { queueApi } from '../../api/queue.api';
import { doctorApi } from '../../api/doctor.api';
import { useFetch } from '../../hooks/useFetch';
import { usePolling } from '../../hooks/usePolling';
import Loader from '../../components/common/Loader.jsx';
import { StatusBadge } from '../../components/common/Table.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { formatDate, toDateKey } from '../../utils/datetime';
import { BoardCard, PriorityBadge, TokenLabel, doctorName, waitText } from '../../components/queue/QueueParts.jsx';

const OPEN = ['waiting', 'called', 'in_consultation'];

function statusLine(t) {
  switch (t.status) {
    case 'waiting':
      return t.ahead === 0
        ? 'You are next. Please stay close to the consulting room.'
        : `${t.ahead} patient${t.ahead === 1 ? '' : 's'} ahead of you · ${waitText(t.estimatedWaitMinutes)}`;
    case 'called':
      return `It's your turn — please go to ${t.room || `Dr. ${doctorName(t)}'s room`} now.`;
    case 'in_consultation':
      return 'You are with the doctor.';
    case 'completed':
      return 'Consultation finished.';
    case 'skipped':
      return 'You were called but did not arrive. Please see the front desk to rejoin the queue.';
    default:
      return 'This token was cancelled.';
  }
}

export default function PatientQueue() {
  const toast = useToast();
  const [doctorId, setDoctorId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const mine = useFetch(useCallback(() => queueApi.mine(), []), []);
  const board = useFetch(useCallback(() => queueApi.board(), []), []);
  const doctors = useFetch(useCallback(() => doctorApi.list({ limit: 100 }), []), []);

  const refresh = useCallback(() => Promise.all([mine.refetch(), board.refetch()]), [mine.refetch, board.refetch]); // eslint-disable-line react-hooks/exhaustive-deps
  usePolling(refresh, 8000);

  async function take(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await queueApi.issue({ doctorId, reason: reason || undefined });
      toast.success(`Your token is ${data.tokenLabel}`);
      setReason('');
      await refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(token) {
    if (!window.confirm(`Give up token ${token.tokenLabel}?`)) return;
    setBusy(true);
    try {
      await queueApi.cancel(token._id);
      toast.success('Token cancelled');
      await refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const tokens = mine.data || [];
  const today = toDateKey();
  const active = tokens.filter((t) => OPEN.includes(t.status));
  const earlier = tokens.filter((t) => !OPEN.includes(t.status) && t.dateKey === today);

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Queue &amp; token</h2>
          <p className="muted">{formatDate(today)} · take a token for a doctor and watch your turn come up. Updates automatically.</p>
        </div>
      </header>

      {mine.loading && !mine.data ? <Loader /> : (
        <section className="stack">
          {active.map((t) => (
            <div key={t._id} className={`card my-token my-token--${t.status}`}>
              <TokenLabel token={t} large />
              <div className="my-token__body">
                <h3>Dr. {doctorName(t)} <StatusBadge status={t.status} /> <PriorityBadge priority={t.priority} /></h3>
                <p className={t.status === 'called' ? 'my-token__alert' : ''}>{statusLine(t)}</p>
                {t.status === 'waiting' && t.nowServing && <p className="muted">Now serving: {t.nowServing}</p>}
              </div>
              {t.status !== 'in_consultation' && (
                <button className="btn btn--danger btn--sm" type="button" disabled={busy} onClick={() => cancel(t)}>Cancel token</button>
              )}
            </div>
          ))}
          {!active.length && <p className="empty-box">You don&rsquo;t have an active token today.</p>}
        </section>
      )}

      <section className="card">
        <h3>Take a token</h3>
        <form onSubmit={take}>
          <div className="grid-2">
            <label className="field">
              <span>Doctor</span>
              <select required value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
                <option value="">Select doctor…</option>
                {(doctors.data || []).filter((d) => d.isAcceptingPatients !== false).map((d) => (
                  <option key={d._id} value={d._id}>Dr. {d.userId?.name} — {d.specialization}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Reason (optional)</span>
              <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
          <button className="btn btn--primary" type="submit" disabled={busy || !doctorId}>Get token</button>
        </form>
      </section>

      <section>
        <h3>Doctors right now</h3>
        {board.loading && !board.data ? <Loader /> : (
          <div className="queue-grid">
            {(board.data || []).map((row) => <BoardCard key={row.doctorId} row={row} />)}
          </div>
        )}
      </section>

      {earlier.length > 0 && (
        <section>
          <h3>Earlier today</h3>
          <div className="stack">
            {earlier.map((t) => (
              <div key={t._id} className="card my-token">
                <TokenLabel token={t} />
                <div className="my-token__body">
                  <p>Dr. {doctorName(t)} <StatusBadge status={t.status} /></p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
