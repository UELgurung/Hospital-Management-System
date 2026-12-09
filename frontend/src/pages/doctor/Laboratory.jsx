import { useCallback, useState } from 'react';
import { labApi } from '../../api/lab.api';
import { patientApi } from '../../api/patient.api';
import { useFetch } from '../../hooks/useFetch';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { currency, formatDateTime } from '../../utils/datetime';

export default function DoctorLaboratory() {
  const toast = useToast();
  const [draft, setDraft] = useState({ patientId: '', priority: 'routine', testIds: [], clinicalNotes: '' });
  const [busy, setBusy] = useState(false);

  const { data: patients } = useFetch(useCallback(() => patientApi.list({ limit: 100 }), []), []);
  const { data: tests } = useFetch(useCallback(() => labApi.listTests({ limit: 100 }), []), []);
  const { data: orders, loading, error, refetch } = useFetch(
    useCallback(() => labApi.listOrders({ limit: 50 }), []),
    []
  );

  function toggle(id) {
    setDraft((d) => ({
      ...d,
      testIds: d.testIds.includes(id) ? d.testIds.filter((x) => x !== id) : [...d.testIds, id],
    }));
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await labApi.createOrder({
        patientId: draft.patientId,
        priority: draft.priority,
        testIds: draft.testIds,
        clinicalNotes: draft.clinicalNotes || undefined,
      });
      toast.success('Lab order sent');
      setDraft({ patientId: '', priority: 'routine', testIds: [], clinicalNotes: '' });
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'n', header: 'Order', render: (r) => <code>{r.orderNumber}</code> },
    { key: 'patient', header: 'Patient', render: (r) => r.patientId?.userId?.name || '—' },
    { key: 'tests', header: 'Tests', render: (r) => r.tests.map((t) => (
      <div key={t._id}>{t.name}: {t.resultValue || 'pending'} {t.flag && t.flag !== 'unspecified' ? `(${t.flag})` : ''}</div>
    )) },
    { key: 'priority', header: 'Priority', render: (r) => <StatusBadge status={r.priority} /> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'when', header: 'Ordered', render: (r) => formatDateTime(r.orderedAt) },
    { key: 'total', header: 'Charge', render: (r) => currency(r.totalAmount) },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Laboratory</h2>
          <p className="muted">Order tests for patients you treat. The lab enters results; you see them here.</p>
        </div>
      </header>

      <form className="card stack" onSubmit={submit}>
        <h3>New order</h3>
        <div className="grid-2">
          <label className="field"><span>Patient *</span>
            <select required value={draft.patientId} onChange={(e) => setDraft({ ...draft, patientId: e.target.value })}>
              <option value="">Select a patient you treat</option>
              {(patients || []).map((p) => <option key={p._id} value={p._id}>{p.userId?.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Priority</span>
            <select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}>
              <option value="routine">routine</option>
              <option value="urgent">urgent</option>
              <option value="stat">stat</option>
            </select>
          </label>
        </div>
        <div className="record__symptoms">
          {(tests || []).map((t) => (
            <label key={t._id} className="chip">
              <input type="checkbox" checked={draft.testIds.includes(t._id)} onChange={() => toggle(t._id)} /> {t.name} ({currency(t.price)})
            </label>
          ))}
        </div>
        <label className="field"><span>Clinical notes</span>
          <textarea rows={2} value={draft.clinicalNotes} onChange={(e) => setDraft({ ...draft, clinicalNotes: e.target.value })} />
        </label>
        <button className="btn btn--primary" disabled={busy || draft.testIds.length === 0}>{busy ? 'Sending…' : 'Send to lab'}</button>
      </form>

      <h3>My orders</h3>
      <Table columns={columns} rows={orders} loading={loading} error={error} empty="You have not ordered any tests yet." />
    </div>
  );
}
