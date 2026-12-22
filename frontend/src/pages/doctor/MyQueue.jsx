import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { queueApi } from '../../api/queue.api';
import { useFetch } from '../../hooks/useFetch';
import { usePolling } from '../../hooks/usePolling';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import Loader from '../../components/common/Loader.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { formatDate, toDateKey, toTimeKey } from '../../utils/datetime';
import { PriorityBadge, TokenActions, TokenLabel, patientName } from '../../components/queue/QueueParts.jsx';

export default function DoctorQueue() {
  const toast = useToast();
  const [room, setRoom] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, loading, error, refetch } = useFetch(useCallback(() => queueApi.list(), []), []);
  usePolling(refetch, 8000);

  const tokens = data || [];
  const current = tokens.find((t) => t.status === 'called' || t.status === 'in_consultation');
  const waiting = useMemo(() => tokens.filter((t) => t.status === 'waiting'), [tokens]); // API already sorts by priority then arrival
  const finished = tokens.filter((t) => ['completed', 'skipped', 'cancelled'].includes(t.status));

  async function run(action, successText) {
    setBusy(true);
    try {
      await action();
      if (successText) toast.success(successText);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      await refetch();
    }
  }

  const callNext = () => run(async () => {
    const { data: t } = await queueApi.callNext({ room: room || undefined });
    toast.success(`Called ${t.tokenLabel} — ${patientName(t)}`);
  });

  const rows = waiting.map((t, i) => ({ ...t, order: i + 1 }));
  const columns = [
    { key: 'order', header: '#', width: '48px' },
    { key: 'token', header: 'Token', render: (t) => <><TokenLabel token={t} /> <PriorityBadge priority={t.priority} /></> },
    { key: 'patient', header: 'Patient', render: (t) => patientName(t) },
    { key: 'reason', header: 'Reason', render: (t) => t.reason || '—' },
    { key: 'since', header: 'Waiting since', render: (t) => toTimeKey(t.queuedAt) },
    { key: 'actions', header: '', render: (t) => <TokenActions token={t} api={queueApi} run={run} busy={busy} /> },
  ];
  const doneColumns = [
    { key: 'token', header: 'Token', render: (t) => <TokenLabel token={t} /> },
    { key: 'patient', header: 'Patient', render: (t) => patientName(t) },
    { key: 'status', header: 'Status', render: (t) => <StatusBadge status={t.status} /> },
    { key: 'time', header: 'Time', render: (t) => toTimeKey(t.completedAt || t.skippedAt || t.cancelledAt || t.issuedAt) },
    { key: 'actions', header: '', render: (t) => <TokenActions token={t} api={queueApi} run={run} busy={busy} /> },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>My queue</h2>
          <p className="muted">{formatDate(toDateKey())} · {waiting.length} waiting. Refreshes automatically.</p>
        </div>
        <button className="btn btn--ghost" type="button" onClick={refetch}>Refresh</button>
      </header>

      {error && <p className="error-box">{error.message}</p>}
      {loading && !data && <Loader />}

      <section className="card desk">
        {current ? (
          <>
            <span className="now-serving__caption">{current.status === 'called' ? 'Called — waiting for patient' : 'In consultation'}</span>
            <div className="desk__row">
              <TokenLabel token={current} large />
              <div>
                <h3>{patientName(current)} <PriorityBadge priority={current.priority} /></h3>
                <p className="muted">
                  {current.reason || 'No reason given'}
                  {current.room ? ` · ${current.room}` : ''}
                  {current.callCount > 1 ? ` · called ${current.callCount}×` : ''}
                </p>
              </div>
            </div>
            <div className="row-actions">
              <TokenActions token={current} api={queueApi} run={run} busy={busy} compact={false} />
              {current.patientId?._id && (
                <Link className="btn" to={`/doctor/patients/${current.patientId._id}`}>Open chart</Link>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="now-serving__caption">Desk is free</span>
            <div className="desk__row">
              <div>
                <h3>{waiting.length ? `${waiting.length} patient${waiting.length === 1 ? '' : 's'} waiting` : 'Nobody waiting'}</h3>
                <p className="muted">
                  {waiting.length ? `Next: ${waiting[0].tokenLabel} — ${patientName(waiting[0])}` : 'New tokens appear here automatically.'}
                </p>
              </div>
            </div>
            <div className="row-actions">
              <input
                aria-label="Room or counter"
                placeholder="Room (optional)"
                maxLength={40}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
              />
              <button className="btn btn--primary btn--lg" type="button" disabled={busy || !waiting.length} onClick={callNext}>
                Call next patient
              </button>
            </div>
          </>
        )}
      </section>

      <section>
        <h3>Waiting ({waiting.length})</h3>
        <Table columns={columns} rows={rows} empty="The queue is empty." />
      </section>

      <section>
        <h3>Finished today ({finished.length})</h3>
        <Table columns={doneColumns} rows={finished} empty="Nothing finished yet." />
      </section>
    </div>
  );
}
