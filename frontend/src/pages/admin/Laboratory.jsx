import { useCallback, useState } from 'react';
import { labApi } from '../../api/lab.api';
import { patientApi } from '../../api/patient.api';
import { doctorApi } from '../../api/doctor.api';
import { useFetch } from '../../hooks/useFetch';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import Modal from '../../components/common/Modal.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { currency, formatDateTime } from '../../utils/datetime';

const BLANK = {
  name: '', code: '', category: 'hematology', sampleType: 'blood', price: '',
  unit: '', normalMin: '', normalMax: '', turnaroundHours: '24',
};

const NEXT = {
  ordered: { status: 'sample_collected', label: 'Mark sample collected' },
  sample_collected: { status: 'in_progress', label: 'Start processing' },
  in_progress: { status: 'completed', label: 'Complete report' },
};

export default function Laboratory() {
  const toast = useToast();
  const [tab, setTab] = useState('orders');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [order, setOrder] = useState(null);
  const [results, setResults] = useState({});
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ patientId: '', doctorId: '', priority: 'routine', testIds: [], clinicalNotes: '' });
  const [busy, setBusy] = useState(false);

  const { data: tests, loading: testsLoading, error: testsError, refetch: refetchTests } = useFetch(
    useCallback(() => labApi.listTests({ limit: 100, includeInactive: 'true' }), []),
    []
  );
  const { data: orders, loading, error, refetch } = useFetch(
    useCallback(() => labApi.listOrders({ limit: 50 }), []),
    []
  );
  const { data: summary, refetch: refetchSummary } = useFetch(useCallback(() => labApi.summary(), []), []);
  const { data: patients } = useFetch(useCallback(() => patientApi.list({ limit: 100 }), []), []);
  const { data: doctors } = useFetch(useCallback(() => doctorApi.list({ limit: 100 }), []), []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function saveTest(e) {
    e.preventDefault();
    setBusy(true);
    const payload = {
      name: form.name,
      code: form.code,
      category: form.category,
      sampleType: form.sampleType,
      price: Number(form.price),
      unit: form.unit || undefined,
      turnaroundHours: Number(form.turnaroundHours || 0),
      ...(form.normalMin !== '' ? { normalMin: Number(form.normalMin) } : {}),
      ...(form.normalMax !== '' ? { normalMax: Number(form.normalMax) } : {}),
    };
    try {
      if (editing === 'new') await labApi.createTest(payload);
      else await labApi.updateTest(editing._id, payload);
      toast.success(editing === 'new' ? 'Test added' : 'Test updated');
      setEditing(null);
      refetchTests();
      refetchSummary();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(test) {
    setForm({
      name: test.name,
      code: test.code,
      category: test.category,
      sampleType: test.sampleType,
      price: String(test.price),
      unit: test.unit || '',
      normalMin: test.normalMin ?? '',
      normalMax: test.normalMax ?? '',
      turnaroundHours: String(test.turnaroundHours ?? 24),
    });
    setEditing(test);
  }

  async function advance(row, status) {
    try {
      await labApi.updateStatus(row._id, { status });
      toast.success(`Order ${row.orderNumber} is now ${status.replaceAll('_', ' ')}`);
      refetch();
      refetchSummary();
      if (order?._id === row._id) setOrder(null);
    } catch (err) {
      toast.error(err.message);
    }
  }

  function openResults(row) {
    const seed = {};
    for (const t of row.tests) seed[t._id] = t.resultValue || '';
    setResults(seed);
    setOrder(row);
  }

  async function saveResults(e) {
    e.preventDefault();
    const payload = order.tests
      .filter((t) => results[t._id])
      .map((t) => ({ itemId: t._id, resultValue: results[t._id] }));
    if (!payload.length) {
      toast.error('Enter at least one result');
      return;
    }
    setBusy(true);
    try {
      const { data: fresh } = await labApi.recordResults(order._id, payload);
      toast.success('Results saved');
      setOrder(fresh);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleTest(id) {
    setDraft((d) => ({
      ...d,
      testIds: d.testIds.includes(id) ? d.testIds.filter((x) => x !== id) : [...d.testIds, id],
    }));
  }

  async function placeOrder(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await labApi.createOrder({
        patientId: draft.patientId,
        doctorId: draft.doctorId,
        priority: draft.priority,
        testIds: draft.testIds,
        clinicalNotes: draft.clinicalNotes || undefined,
      });
      toast.success('Lab order placed');
      setCreating(false);
      setDraft({ patientId: '', doctorId: '', priority: 'routine', testIds: [], clinicalNotes: '' });
      refetch();
      refetchSummary();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const testColumns = [
    { key: 'code', header: 'Code', render: (t) => <code>{t.code}</code> },
    { key: 'name', header: 'Test', render: (t) => (
      <div>
        <strong>{t.name}</strong>
        {!t.isActive && <span className="badge badge--cancelled">inactive</span>}
        <div className="muted">{t.sampleType} · {t.normalRange || 'no numeric range'}</div>
      </div>
    ) },
    { key: 'category', header: 'Category' },
    { key: 'price', header: 'Price', render: (t) => currency(t.price) },
    { key: 'actions', header: '', render: (t) => (
      <div className="row-gap">
        <button className="btn btn--ghost btn--sm" onClick={() => openEdit(t)}>Edit</button>
        {t.isActive && (
          <button className="btn btn--danger btn--sm" onClick={async () => {
            try {
              await labApi.deactivateTest(t._id);
              toast.success('Test deactivated');
              refetchTests();
            } catch (err) { toast.error(err.message); }
          }}>Deactivate</button>
        )}
      </div>
    ) },
  ];

  const orderColumns = [
    { key: 'n', header: 'Order', render: (r) => <code>{r.orderNumber}</code> },
    { key: 'patient', header: 'Patient', render: (r) => r.patientId?.userId?.name || '—' },
    { key: 'doctor', header: 'Doctor', render: (r) => r.doctorId?.userId?.name || '—' },
    { key: 'tests', header: 'Tests', render: (r) => r.tests.map((t) => t.code).join(', ') },
    { key: 'priority', header: 'Priority', render: (r) => <StatusBadge status={r.priority} /> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'when', header: 'Ordered', render: (r) => formatDateTime(r.orderedAt) },
    { key: 'actions', header: '', render: (r) => (
      <div className="row-gap">
        <button className="btn btn--ghost btn--sm" onClick={() => openResults(r)}>Open</button>
        {NEXT[r.status] && r.status !== 'in_progress' && (
          <button className="btn btn--primary btn--sm" onClick={() => advance(r, NEXT[r.status].status)}>
            {NEXT[r.status].label}
          </button>
        )}
        {r.status !== 'completed' && r.status !== 'cancelled' && (
          <button className="btn btn--danger btn--sm" onClick={() => advance(r, 'cancelled')}>Cancel</button>
        )}
      </div>
    ) },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Laboratory</h2>
          <p className="muted">Orders move from collected sample to a completed report. Numeric results are flagged against the reference range.</p>
        </div>
        {tab === 'tests'
          ? <button className="btn btn--primary" onClick={() => { setForm(BLANK); setEditing('new'); }}>+ Add test</button>
          : <button className="btn btn--primary" onClick={() => setCreating(true)}>+ New order</button>}
      </header>

      {summary && (
        <div className="stat-row">
          <div className="stat"><span>Tests</span><strong>{summary.testCount}</strong></div>
          <div className="stat stat--warn"><span>Open orders</span><strong>{summary.open}</strong></div>
          <div className="stat"><span>In progress</span><strong>{summary.inProgress}</strong></div>
          <div className="stat"><span>Completed</span><strong>{summary.completed}</strong></div>
        </div>
      )}

      <div className="tabs">
        <button className={`tab${tab === 'orders' ? ' is-active' : ''}`} onClick={() => setTab('orders')}>Orders</button>
        <button className={`tab${tab === 'tests' ? ' is-active' : ''}`} onClick={() => setTab('tests')}>Test catalogue</button>
      </div>

      {tab === 'tests' && (
        <Table columns={testColumns} rows={tests} loading={testsLoading} error={testsError} empty="No lab tests yet." />
      )}
      {tab === 'orders' && (
        <Table columns={orderColumns} rows={orders} loading={loading} error={error} empty="No lab orders yet." />
      )}

      <Modal
        open={Boolean(editing)}
        title={editing === 'new' ? 'New lab test' : `Edit ${editing?.name || ''}`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn btn--primary" form="test-form" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </>
        }
      >
        <form id="test-form" onSubmit={saveTest}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required value={form.name} onChange={set('name')} /></label>
            <label className="field"><span>Code *</span><input required value={form.code} onChange={set('code')} placeholder="CBC" /></label>
          </div>
          <div className="grid-2">
            <label className="field"><span>Category</span>
              <select value={form.category} onChange={set('category')}>
                {['hematology', 'biochemistry', 'microbiology', 'pathology', 'radiology', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="field"><span>Sample</span>
              <select value={form.sampleType} onChange={set('sampleType')}>
                {['blood', 'urine', 'swab', 'stool', 'imaging', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <div className="grid-2">
            <label className="field"><span>Price *</span><input required type="number" min="0" value={form.price} onChange={set('price')} /></label>
            <label className="field"><span>Unit</span><input value={form.unit} onChange={set('unit')} placeholder="mg/dL" /></label>
          </div>
          <div className="grid-2">
            <label className="field"><span>Normal min</span><input type="number" step="any" value={form.normalMin} onChange={set('normalMin')} /></label>
            <label className="field"><span>Normal max</span><input type="number" step="any" value={form.normalMax} onChange={set('normalMax')} /></label>
          </div>
          <label className="field"><span>Turnaround (hours)</span><input type="number" min="0" value={form.turnaroundHours} onChange={set('turnaroundHours')} /></label>
        </form>
      </Modal>

      <Modal
        open={creating}
        title="New lab order"
        onClose={() => setCreating(false)}
        width={640}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setCreating(false)}>Cancel</button>
            <button className="btn btn--primary" form="order-form" disabled={busy || draft.testIds.length === 0}>{busy ? 'Saving…' : 'Place order'}</button>
          </>
        }
      >
        <form id="order-form" className="stack" onSubmit={placeOrder}>
          <div className="grid-2">
            <label className="field"><span>Patient *</span>
              <select required value={draft.patientId} onChange={(e) => setDraft({ ...draft, patientId: e.target.value })}>
                <option value="">Select</option>
                {(patients || []).map((p) => <option key={p._id} value={p._id}>{p.userId?.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Requesting doctor *</span>
              <select required value={draft.doctorId} onChange={(e) => setDraft({ ...draft, doctorId: e.target.value })}>
                <option value="">Select</option>
                {(doctors || []).map((d) => <option key={d._id} value={d._id}>{d.userId?.name} — {d.specialization}</option>)}
              </select>
            </label>
          </div>
          <label className="field"><span>Priority</span>
            <select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}>
              <option value="routine">routine</option>
              <option value="urgent">urgent</option>
              <option value="stat">stat</option>
            </select>
          </label>
          <div>
            <span className="muted">Tests</span>
            <div className="record__symptoms">
              {(tests || []).filter((t) => t.isActive).map((t) => (
                <label key={t._id} className="chip">
                  <input type="checkbox" checked={draft.testIds.includes(t._id)} onChange={() => toggleTest(t._id)} /> {t.code}
                </label>
              ))}
            </div>
          </div>
          <label className="field"><span>Clinical notes</span>
            <textarea rows={2} value={draft.clinicalNotes} onChange={(e) => setDraft({ ...draft, clinicalNotes: e.target.value })} />
          </label>
        </form>
      </Modal>

      <Modal
        open={Boolean(order)}
        title={order ? `${order.orderNumber} — ${order.patientId?.userId?.name || ''}` : ''}
        onClose={() => setOrder(null)}
        width={640}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setOrder(null)}>Close</button>
            {order && order.status !== 'ordered' && order.status !== 'completed' && order.status !== 'cancelled' && (
              <button className="btn btn--primary" form="results-form" disabled={busy}>{busy ? 'Saving…' : 'Save results'}</button>
            )}
            {order?.status === 'in_progress' && (
              <button className="btn btn--primary" onClick={() => advance(order, 'completed')}>Complete report</button>
            )}
          </>
        }
      >
        {order && (
          <form id="results-form" className="stack" onSubmit={saveResults}>
            <p className="muted">
              <StatusBadge status={order.status} /> <StatusBadge status={order.priority} /> {order.clinicalNotes}
            </p>
            {order.tests.map((t) => (
              <label className="field" key={t._id}>
                <span>{t.name} {t.normalRange ? `(${t.normalRange})` : ''} {t.flag && t.flag !== 'unspecified' ? `· ${t.flag}` : ''}</span>
                <input
                  value={results[t._id] ?? ''}
                  disabled={order.status === 'ordered' || order.status === 'completed' || order.status === 'cancelled'}
                  onChange={(e) => setResults({ ...results, [t._id]: e.target.value })}
                  placeholder={order.status === 'ordered' ? 'Collect the sample first' : 'Result'}
                />
              </label>
            ))}
          </form>
        )}
      </Modal>
    </div>
  );
}
