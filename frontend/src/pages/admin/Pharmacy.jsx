import { useCallback, useState } from 'react';
import { pharmacyApi } from '../../api/pharmacy.api';
import { useFetch } from '../../hooks/useFetch';
import Table from '../../components/common/Table.jsx';
import Modal from '../../components/common/Modal.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { currency, formatDate } from '../../utils/datetime';

const BLANK = {
  name: '', genericName: '', category: 'other', strength: '', form: 'tablet',
  manufacturer: '', unitPrice: '', reorderLevel: '10',
};
const STOCK_BLANK = { batchNumber: '', quantity: '', expiryDate: '', costPrice: '', supplier: '' };

export default function Pharmacy() {
  const toast = useToast();
  const [lowOnly, setLowOnly] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [stockFor, setStockFor] = useState(null);
  const [stock, setStock] = useState(STOCK_BLANK);
  const [batches, setBatches] = useState([]);
  const [busy, setBusy] = useState(false);

  const fetcher = useCallback(
    () => pharmacyApi.listMedicines({ limit: 100, includeInactive: 'true', ...(lowOnly ? { lowStock: 'true' } : {}) }),
    [lowOnly]
  );
  const { data, loading, error, refetch } = useFetch(fetcher, [lowOnly]);
  const { data: summary, refetch: refetchSummary } = useFetch(useCallback(() => pharmacyApi.summary(), []), []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function openNew() {
    setForm(BLANK);
    setEditing('new');
  }

  function openEdit(med) {
    setForm({
      name: med.name,
      genericName: med.genericName || '',
      category: med.category,
      strength: med.strength,
      form: med.form,
      manufacturer: med.manufacturer || '',
      unitPrice: String(med.unitPrice),
      reorderLevel: String(med.reorderLevel),
    });
    setEditing(med);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const payload = {
      ...form,
      unitPrice: Number(form.unitPrice),
      reorderLevel: Number(form.reorderLevel || 0),
      genericName: form.genericName || undefined,
      manufacturer: form.manufacturer || undefined,
    };
    try {
      if (editing === 'new') await pharmacyApi.createMedicine(payload);
      else await pharmacyApi.updateMedicine(editing._id, payload);
      toast.success(editing === 'new' ? 'Medicine added' : 'Medicine updated');
      setEditing(null);
      refetch();
      refetchSummary();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(med) {
    try {
      await pharmacyApi.deactivateMedicine(med._id);
      toast.success(`${med.name} deactivated`);
      refetch();
      refetchSummary();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function openStock(med) {
    setStock(STOCK_BLANK);
    setStockFor(med);
    try {
      const { data: rows } = await pharmacyApi.listBatches(med._id);
      setBatches(rows || []);
    } catch (err) {
      toast.error(err.message);
      setBatches([]);
    }
  }

  async function receive(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await pharmacyApi.receiveStock(stockFor._id, {
        batchNumber: stock.batchNumber,
        quantity: Number(stock.quantity),
        expiryDate: stock.expiryDate,
        ...(stock.costPrice !== '' ? { costPrice: Number(stock.costPrice) } : {}),
        supplier: stock.supplier || undefined,
      });
      toast.success('Stock received');
      setStockFor(null);
      refetch();
      refetchSummary();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    {
      key: 'name', header: 'Medicine', render: (m) => (
        <div>
          <strong>{m.name}</strong> <span className="muted">{m.strength}</span>
          {!m.isActive && <span className="badge badge--cancelled">inactive</span>}
          {m.isLowStock && <span className="badge badge--high">low stock</span>}
          <div className="muted">{m.genericName} · {m.form}</div>
        </div>
      )
    },
    { key: 'category', header: 'Category' },
    {
      key: 'stockOnHand', header: 'On hand', render: (m) => (
        <div>
          {m.stockOnHand}
          {m.expiringSoon > 0 && <div className="muted">{m.expiringSoon} expiring in 30 days</div>}
        </div>
      )
    },
    { key: 'reorderLevel', header: 'Reorder at' },
    { key: 'unitPrice', header: 'Price', render: (m) => currency(m.unitPrice) },
    {
      key: 'actions', header: '', render: (m) => (
        <div className="row-gap">
          <button className="btn btn--ghost btn--sm" onClick={() => openStock(m)}>Stock</button>
          <button className="btn btn--ghost btn--sm" onClick={() => openEdit(m)}>Edit</button>
          {m.isActive && <button className="btn btn--danger btn--sm" onClick={() => deactivate(m)}>Deactivate</button>}
        </div>
      )
    },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Pharmacy</h2>
          <p className="muted">Catalogue, batches and reorder alerts. Dispensing uses the earliest expiry first.</p>
        </div>
        <button className="btn btn--primary" onClick={openNew}>+ Add medicine</button>
      </header>

      {summary && (
        <div className="stat-row">
          <div className="stat"><span>Active medicines</span><strong>{summary.skuCount}</strong></div>
          <div className="stat stat--warn"><span>Low stock</span><strong>{summary.lowStock}</strong></div>
          <div className="stat"><span>Units expiring</span><strong>{summary.expiringUnits}</strong></div>
          <div className="stat"><span>Dispensed today</span><strong>{summary.dispensesToday}</strong></div>
        </div>
      )}

      <div className="tabs">
        <button className={`tab${!lowOnly ? ' is-active' : ''}`} onClick={() => setLowOnly(false)}>All medicines</button>
        <button className={`tab${lowOnly ? ' is-active' : ''}`} onClick={() => setLowOnly(true)}>Low stock</button>
      </div>

      <Table columns={columns} rows={data} loading={loading} error={error} empty="No medicines in the catalogue." />

      <Modal
        open={Boolean(editing)}
        title={editing === 'new' ? 'New medicine' : `Edit ${editing?.name || ''}`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn btn--primary" form="med-form" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </>
        }
      >
        <form id="med-form" onSubmit={save}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required minLength={2} value={form.name} onChange={set('name')} /></label>
            <label className="field"><span>Strength *</span><input required value={form.strength} onChange={set('strength')} placeholder="500mg" /></label>
          </div>
          <label className="field"><span>Generic name</span><input value={form.genericName} onChange={set('genericName')} /></label>
          <div className="grid-2">
            <label className="field"><span>Category</span>
              <select value={form.category} onChange={set('category')}>
                {['analgesic', 'antibiotic', 'antihypertensive', 'antidiabetic', 'vitamin', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="field"><span>Form</span>
              <select value={form.form} onChange={set('form')}>
                {['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <label className="field"><span>Manufacturer</span><input value={form.manufacturer} onChange={set('manufacturer')} /></label>
          <div className="grid-2">
            <label className="field"><span>Unit price *</span><input required type="number" min="0" step="0.01" value={form.unitPrice} onChange={set('unitPrice')} /></label>
            <label className="field"><span>Reorder level</span><input type="number" min="0" value={form.reorderLevel} onChange={set('reorderLevel')} /></label>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(stockFor)}
        title={`Stock — ${stockFor?.name || ''} ${stockFor?.strength || ''}`}
        onClose={() => setStockFor(null)}
        width={640}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setStockFor(null)}>Close</button>
            <button className="btn btn--primary" form="stock-form" disabled={busy}>{busy ? 'Saving…' : 'Receive batch'}</button>
          </>
        }
      >
        {batches.length === 0 && <p className="muted">No batches yet.</p>}
        {batches.length > 0 && (
          <ul className="rx__list">
            {batches.map((b) => (
              <li key={b._id}>
                <strong>{b.batchNumber}</strong> — {b.quantityRemaining} of {b.quantityReceived} left, expires {formatDate(b.expiryDate)}
                {b.supplier ? ` · ${b.supplier}` : ''}
              </li>
            ))}
          </ul>
        )}
        <form id="stock-form" onSubmit={receive}>
          <div className="grid-2">
            <label className="field"><span>Batch number *</span><input required value={stock.batchNumber} onChange={(e) => setStock({ ...stock, batchNumber: e.target.value })} /></label>
            <label className="field"><span>Quantity *</span><input required type="number" min="1" value={stock.quantity} onChange={(e) => setStock({ ...stock, quantity: e.target.value })} /></label>
          </div>
          <div className="grid-2">
            <label className="field"><span>Expiration *</span><input required type="date" value={stock.expiryDate} onChange={(e) => setStock({ ...stock, expiryDate: e.target.value })} /></label>
            <label className="field"><span>Cost price</span><input type="number" min="0" step="0.01" value={stock.costPrice} onChange={(e) => setStock({ ...stock, costPrice: e.target.value })} /></label>
          </div>
          <label className="field"><span>Supplier</span><input value={stock.supplier} onChange={(e) => setStock({ ...stock, supplier: e.target.value })} /></label>
        </form>
      </Modal>
    </div>
  );
}
