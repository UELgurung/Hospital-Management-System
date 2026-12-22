import { useCallback, useMemo, useState } from 'react';
import { queueApi } from '../../api/queue.api';
import { patientApi } from '../../api/patient.api';
import { doctorApi } from '../../api/doctor.api';
import { useFetch } from '../../hooks/useFetch';
import { usePolling } from '../../hooks/usePolling';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import Loader from '../../components/common/Loader.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { formatDate, toDateKey, toTimeKey } from '../../utils/datetime';
import { BoardCard, PriorityBadge, TokenActions, TokenLabel, doctorName, patientName, waitText } from '../../components/queue/QueueParts.jsx';

const STATUS_FILTERS = ['all', 'waiting', 'called', 'in_consultation', 'completed', 'skipped', 'cancelled'];
const empty = { patientId: '', doctorId: '', priority: 'normal', reason: '' };

export default function QueueManagement() {
  const toast = useToast();
  const [form, setForm] = useState(empty);
  const [doctorFilter, setDoctorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const board = useFetch(useCallback(() => queueApi.board(), []), []);
  const tokens = useFetch(
    useCallback(
      () => queueApi.list({
        ...(doctorFilter ? { doctorId: doctorFilter } : {}),
        ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
      }),
      [doctorFilter, statusFilter]
    ),
    [doctorFilter, statusFilter]
  );
  const patients = useFetch(useCallback(() => patientApi.list({ limit: 100 }), []), []);
  const doctors = useFetch(useCallback(() => doctorApi.list({ limit: 100 }), []), []);

  const refresh = useCallback(() => Promise.all([board.refetch(), tokens.refetch()]), [board.refetch, tokens.refetch]); // eslint-disable-line react-hooks/exhaustive-deps
  usePolling(refresh, 10000);

  async function run(action, successText) {
    setBusy(true);
    try {
      await action();
      if (successText) toast.success(successText);
      await refresh();
    } catch (err) {
      toast.error(err.message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function issue(e) {
    e.preventDefault();
    await run(async () => {
      const { data } = await queueApi.issue({
        patientId: form.patientId,
        doctorId: form.doctorId,
        priority: form.priority,
        reason: form.reason || undefined,
      });
      toast.success(`Token ${data.tokenLabel} issued — ${data.ahead ?? 0} ahead`);
      setForm((f) => ({ ...empty, doctorId: f.doctorId }));
    });
  }

  const stats = useMemo(() => {
    const rows = board.data || [];
    return {
      waiting: rows.reduce((s, r) => s + r.waitingCount, 0),
      serving: rows.filter((r) => r.nowServing).length,
      done: rows.reduce((s, r) => s + r.completedCount, 0),
      skipped: rows.reduce((s, r) => s + r.skippedCount, 0),
    };
  }, [board.data]);

  const columns = [
    { key: 'token', header: 'Token', render: (t) => <><TokenLabel token={t} /> <PriorityBadge priority={t.priority} /></> },
    { key: 'patient', header: 'Patient', render: (t) => patientName(t) },
    { key: 'doctor', header: 'Doctor', render: (t) => `Dr. ${doctorName(t)}` },
    { key: 'status', header: 'Status', render: (t) => <StatusBadge status={t.status} /> },
    { key: 'issued', header: 'Issued', render: (t) => toTimeKey(t.issuedAt) },
    { key: 'wait', header: 'Wait', render: (t) => (t.status === 'waiting' ? `${t.ahead ?? '—'} ahead · ${waitText(t.estimatedWaitMinutes)}` : '—') },
    { key: 'actions', header: '', render: (t) => <TokenActions token={t} api={queueApi} run={run} busy={busy} /> },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Queue &amp; tokens</h2>
          <p className="muted">{formatDate(toDateKey())} · token numbers restart every day, per doctor. Refreshes every 10 seconds.</p>
        </div>
        <button className="btn btn--ghost" type="button" onClick={refresh}>Refresh</button>
      </header>

      <div className="stat-row">
        <div className="stat"><span>Waiting</span><strong>{stats.waiting}</strong></div>
        <div className="stat"><span>Being served</span><strong>{stats.serving}</strong></div>
        <div className="stat"><span>Completed today</span><strong>{stats.done}</strong></div>
        <div className="stat stat--warn"><span>No-shows</span><strong>{stats.skipped}</strong></div>
      </div>

      <section className="card">
        <h3>Issue a token</h3>
        <p className="muted">For walk-in patients. Priority and emergency tokens are served before normal ones.</p>
        <form onSubmit={issue}>
          <div className="grid-2">
            <label className="field">
              <span>Patient</span>
              <select required value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
                <option value="">Select patient…</option>
                {(patients.data || []).map((p) => (
                  <option key={p._id} value={p._id}>{p.userId?.name || p._id}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Doctor</span>
              <select required value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}>
                <option value="">Select doctor…</option>
                {(doctors.data || []).filter((d) => d.isAcceptingPatients !== false).map((d) => (
                  <option key={d._id} value={d._id}>Dr. {d.userId?.name} — {d.specialization}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Priority</span>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="normal">Normal</option>
                <option value="priority">Priority (elderly, pregnant, disabled)</option>
                <option value="emergency">Emergency</option>
              </select>
            </label>
            <label className="field">
              <span>Reason (optional)</span>
              <input value={form.reason} maxLength={500} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </label>
          </div>
          <button className="btn btn--primary" type="submit" disabled={busy || !form.patientId || !form.doctorId}>Issue token</button>
        </form>
      </section>

      <section>
        <h3>Live board</h3>
        {board.loading && !board.data ? <Loader /> : board.error ? <p className="error-box">{board.error.message}</p> : (
          <div className="queue-grid">
            {(board.data || []).map((row) => (
              <BoardCard
                key={row.doctorId}
                row={row}
                action={(
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={busy || !row.waitingCount}
                    onClick={() => run(async () => {
                      const { data } = await queueApi.callNext({ doctorId: row.doctorId });
                      toast.success(`Called ${data.tokenLabel}`);
                    })}
                  >
                    Call next
                  </button>
                )}
              />
            ))}
            {!(board.data || []).length && <p className="empty-box">No doctors are accepting patients.</p>}
          </div>
        )}
      </section>

      <section>
        <h3>Today&rsquo;s tokens</h3>
        <div className="row-actions" style={{ flexWrap: 'wrap' }}>
          <select aria-label="Filter by doctor" value={doctorFilter} onChange={(e) => setDoctorFilter(e.target.value)}>
            <option value="">All doctors</option>
            {(doctors.data || []).map((d) => <option key={d._id} value={d._id}>Dr. {d.userId?.name}</option>)}
          </select>
          <div className="tabs">
            {STATUS_FILTERS.map((s) => (
              <button key={s} type="button" className={`tab${statusFilter === s ? ' is-active' : ''}`} onClick={() => setStatusFilter(s)}>
                {s.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
        <Table columns={columns} rows={tokens.data} loading={tokens.loading && !tokens.data} error={tokens.error} empty="No tokens match these filters." />
      </section>
    </div>
  );
}
