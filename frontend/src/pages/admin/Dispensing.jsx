import { useCallback, useState } from 'react';
import { pharmacyApi } from '../../api/pharmacy.api';
import { patientApi } from '../../api/patient.api';
import { useFetch } from '../../hooks/useFetch';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import Modal from '../../components/common/Modal.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { currency, formatDateTime } from '../../utils/datetime';

export default function Dispensing() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [prescriptionId, setPrescriptionId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([{ medicineId: '', quantity: '1' }]);
  const [busy, setBusy] = useState(false);

  const { data: queue, loading: queueLoading, error: queueError, refetch: refetchQueue } = useFetch(
    useCallback(() => pharmacyApi.queue({ limit: 50 }), []),
    []
  );
  const { data: dispenses, loading, error, refetch } = useFetch(
    useCallback(() => pharmacyApi.listDispenses({ limit: 50 }), []),
    []
  );
  const { data: patients } = useFetch(useCallback(() => patientApi.list({ limit: 100 }), []), []);
  const { data: medicines } = useFetch(
    useCallback(() => pharmacyApi.listMedicines({ limit: 100 }), []),
    []
  );

  function startBlank() {
    setPatientId('');
    setPrescriptionId('');
    setNotes('');
    setLines([{ medicineId: '', quantity: '1' }]);
    setOpen(true);
  }

  function startFromPrescription(rx) {
    setPatientId(rx.patientId?._id || rx.patientId);
    setPrescriptionId(rx._id);
    setNotes(rx.advice || '');
    const catalog = medicines || [];
    const matched = (rx.medicines || []).map((item) => {
      const hit = catalog.find((m) => m.name.toLowerCase() === item.name.toLowerCase());
      return { medicineId: hit?._id || '', quantity: '1' };
    });
    setLines(matched.length ? matched : [{ medicineId: '', quantity: '1' }]);
    setOpen(true);
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await pharmacyApi.createDispense({
        patientId,
        ...(prescriptionId ? { prescriptionId } : {}),
        notes: notes || undefined,
        items: lines
          .filter((l) => l.medicineId)
          .map((l) => ({ medicineId: l.medicineId, quantity: Number(l.quantity) })),
      });
      toast.success('Medicines dispensed');
      setOpen(false);
      refetch();
      refetchQueue();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(row) {
    try {
      await pharmacyApi.cancelDispense(row._id, 'Returned to stock');
      toast.success('Dispense cancelled and stock restored');
      refetch();
      refetchQueue();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const queueColumns = [
    { key: 'patient', header: 'Patient', render: (r) => r.patientId?.userId?.name || '—' },
    { key: 'doctor', header: 'Doctor', render: (r) => r.doctorId?.userId?.name || '—' },
    { key: 'issued', header: 'Issued', render: (r) => formatDateTime(r.issuedAt) },
    { key: 'meds', header: 'Prescribed', render: (r) => (r.medicines || []).map((m) => `${m.name} ${m.dosage}`).join(', ') },
    { key: 'actions', header: '', render: (r) => (
      <button className="btn btn--primary btn--sm" onClick={() => startFromPrescription(r)}>Dispense</button>
    ) },
  ];

  const columns = [
    { key: 'n', header: 'Dispense', render: (r) => <code>{r.dispenseNumber}</code> },
    { key: 'patient', header: 'Patient', render: (r) => r.patientId?.userId?.name || '—' },
    { key: 'items', header: 'Items', render: (r) => r.items.map((i) => `${i.name} ×${i.quantity}`).join(', ') },
    { key: 'total', header: 'Total', render: (r) => currency(r.totalAmount) },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'actions', header: '', render: (r) => r.status === 'dispensed' && (
      <button className="btn btn--danger btn--sm" onClick={() => cancel(r)}>Cancel</button>
    ) },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Dispensing</h2>
          <p className="muted">Unfilled prescriptions stay in the queue until a dispense is recorded. Cancelling puts the units back.</p>
        </div>
        <button className="btn btn--primary" onClick={startBlank}>+ Dispense</button>
      </header>

      <h3>Waiting prescriptions</h3>
      <Table columns={queueColumns} rows={queue} loading={queueLoading} error={queueError} empty="No prescriptions waiting." />

      <h3>Recent dispenses</h3>
      <Table columns={columns} rows={dispenses} loading={loading} error={error} empty="Nothing dispensed yet." />

      <Modal
        open={open}
        title="Dispense medicines"
        onClose={() => setOpen(false)}
        width={640}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn btn--primary" form="dispense-form" disabled={busy}>{busy ? 'Saving…' : 'Dispense'}</button>
          </>
        }
      >
        <form id="dispense-form" className="stack" onSubmit={submit}>
          <label className="field">
            <span>Patient *</span>
            <select required value={patientId} onChange={(e) => setPatientId(e.target.value)}>
              <option value="">Select patient</option>
              {(patients || []).map((p) => (
                <option key={p._id} value={p._id}>{p.userId?.name || p._id}</option>
              ))}
            </select>
          </label>
          {prescriptionId && <p className="muted">Linked to a prescription. Stock is taken from the earliest expiry batch.</p>}
          {lines.map((line, i) => (
            <div className="grid-2" key={i}>
              <label className="field">
                <span>Medicine</span>
                <select value={line.medicineId} onChange={(e) => {
                  const next = [...lines];
                  next[i] = { ...line, medicineId: e.target.value };
                  setLines(next);
                }}>
                  <option value="">Select</option>
                  {(medicines || []).map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.name} {m.strength} ({m.stockOnHand} in stock)
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Quantity</span>
                <input type="number" min="1" value={line.quantity} onChange={(e) => {
                  const next = [...lines];
                  next[i] = { ...line, quantity: e.target.value };
                  setLines(next);
                }} />
              </label>
            </div>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLines([...lines, { medicineId: '', quantity: '1' }])}>
            + Add line
          </button>
          <label className="field">
            <span>Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </form>
      </Modal>
    </div>
  );
}
