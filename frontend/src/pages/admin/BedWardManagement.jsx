import { useCallback, useEffect, useMemo, useState } from 'react';
import { wardApi, bedApi, admissionApi } from '../../api/bedWard.api';
import { patientApi } from '../../api/patient.api';
import { doctorApi } from '../../api/doctor.api';
import Table, { StatusBadge } from '../../components/common/Table.jsx';

const emptyWard = { name: '', code: '', type: 'general', floor: 'Ground floor', description: '' };
const emptyBed = { bedNumber: '', wardId: '', type: 'standard', notes: '' };
const emptyAdmission = { patientId: '', doctorId: '', bedId: '', admissionDate: new Date().toISOString().slice(0, 16), admissionReason: '' };

function displayName(profile) {
  return profile?.userId?.name || profile?.name || profile?._id || 'Unknown';
}
function date(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

export default function BedWardManagement() {
  const [tab, setTab] = useState('overview');
  const [wards, setWards] = useState([]);
  const [beds, setBeds] = useState([]);
  const [admissions, setAdmissions] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [summary, setSummary] = useState({});
  const [wardForm, setWardForm] = useState(emptyWard);
  const [bedForm, setBedForm] = useState(emptyBed);
  const [admissionForm, setAdmissionForm] = useState(emptyAdmission);
  const [editingWard, setEditingWard] = useState(null);
  const [editingBed, setEditingBed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [bedFilter, setBedFilter] = useState('all');
  const [transferAdmission, setTransferAdmission] = useState(null);
  const [transferBedId, setTransferBedId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [w, b, s, a, p, d] = await Promise.all([
        wardApi.list({ includeInactive: 'false' }), bedApi.list(), bedApi.summary(),
        admissionApi.list(), patientApi.list({ limit: 100 }), doctorApi.list({ limit: 100 }),
      ]);
      setWards(w.data || []);
      setBeds(b.data || []);
      setSummary(s.data || {});
      setAdmissions(a.data || []);
      setPatients(p.data || []);
      setDoctors(d.data || []);
    } catch (e) {
      setError(e.message || 'Unable to load bed and ward information.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const availableBeds = useMemo(() => beds.filter((b) => b.status === 'available'), [beds]);
  const filteredBeds = useMemo(
    () => bedFilter === 'all' ? beds : beds.filter((b) => b.status === bedFilter),
    [beds, bedFilter]
  );

  async function perform(action, successText) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(successText); await load(); }
    catch (e) { setError(e.message || 'The operation failed.'); }
    finally { setBusy(false); }
  }

  async function saveWard(e) {
    e.preventDefault();
    await perform(
      () => editingWard ? wardApi.update(editingWard, wardForm) : wardApi.create(wardForm),
      editingWard ? 'Ward updated.' : 'Ward created.'
    );
    setWardForm(emptyWard); setEditingWard(null);
  }
  async function saveBed(e) {
    e.preventDefault();
    await perform(
      () => editingBed ? bedApi.update(editingBed, bedForm) : bedApi.create(bedForm),
      editingBed ? 'Bed updated.' : 'Bed created.'
    );
    setBedForm(emptyBed); setEditingBed(null);
  }
  async function admitPatient(e) {
    e.preventDefault();
    await perform(() => admissionApi.admit({
      ...admissionForm,
      admissionDate: new Date(admissionForm.admissionDate).toISOString(),
    }), 'Patient admitted and bed allocated.');
    setAdmissionForm(emptyAdmission);
  }
  async function discharge(admission) {
    if (!window.confirm('Discharge this patient and release the assigned bed?')) return;
    await perform(() => admissionApi.discharge(admission._id), 'Patient discharged and bed released.');
  }
  async function transferPatient(e) {
    e.preventDefault();
    if (!transferAdmission || !transferBedId) return;
    await perform(
      () => admissionApi.transfer(transferAdmission._id, { bedId: transferBedId, reason: transferReason }),
      'Patient transferred to the selected bed.'
    );
    setTransferAdmission(null); setTransferBedId(''); setTransferReason('');
  }
  async function removeWard(ward) {
    if (!window.confirm(`Delete ward ${ward.name}?`)) return;
    await perform(() => wardApi.remove(ward._id), 'Ward deleted.');
  }
  async function removeBed(bed) {
    if (!window.confirm(`Deactivate bed ${bed.bedNumber}?`)) return;
    await perform(() => bedApi.remove(bed._id), 'Bed deactivated.');
  }

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Bed &amp; Ward Management</h2>
          <p className="muted">Manage hospital wards, bed availability, patient admissions and discharges.</p>
        </div>
        <button className="btn btn--ghost" onClick={load} type="button">Refresh data</button>
      </header>

      {error && <p className="error-box" role="alert">{error}</p>}
      {message && <p className="success-box" role="status">{message}</p>}

      <div className="stat-row">
        <div className="stat"><span>Total beds</span><strong>{summary.totalBeds ?? 0}</strong></div>
        <div className="stat"><span>Available beds</span><strong>{summary.availableBeds ?? 0}</strong></div>
        <div className="stat stat--warn"><span>Occupied beds</span><strong>{summary.occupiedBeds ?? 0}</strong></div>
        <div className="stat"><span>Maintenance</span><strong>{summary.maintenanceBeds ?? 0}</strong></div>
        <div className="stat"><span>Active wards</span><strong>{summary.wards ?? 0}</strong></div>
      </div>

      <div className="quick" style={{ margin: '20px 0' }}>
        {[
          ['overview', 'Overview'], ['wards', 'Wards'], ['beds', 'Beds'],
          ['admissions', 'Admissions'], ['new-admission', 'Admit patient'],
        ].map(([key, label]) => (
          <button key={key} type="button" className={`btn ${tab === key ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <section className="card">
          <h3>Ward occupancy</h3>
          <Table
            rows={wards}
            columns={[
              { key: 'name', header: 'Ward' },
              { key: 'code', header: 'Code' },
              { key: 'type', header: 'Type', render: (w) => w.type },
              { key: 'floor', header: 'Floor' },
              { key: 'totalBeds', header: 'Total beds' },
              { key: 'availableBeds', header: 'Available' },
              { key: 'occupiedBeds', header: 'Occupied' },
            ]}
            empty="No wards have been created yet."
          />
        </section>
      )}

      {tab === 'wards' && (
        <div className="stack">
          <form className="card" onSubmit={saveWard}>
            <h3>{editingWard ? 'Edit ward' : 'Add new ward'}</h3>
            <div className="bedward-grid">
              <label className="field"><span>Ward name *</span><input required minLength="2" value={wardForm.name} onChange={(e) => setWardForm({ ...wardForm, name: e.target.value })} placeholder="e.g. General Ward A" /></label>
              <label className="field"><span>Ward code *</span><input required value={wardForm.code} onChange={(e) => setWardForm({ ...wardForm, code: e.target.value.toUpperCase() })} placeholder="e.g. GEN-A" /></label>
              <label className="field"><span>Ward type</span><select value={wardForm.type} onChange={(e) => setWardForm({ ...wardForm, type: e.target.value })}>{['general', 'icu', 'private', 'emergency', 'maternity', 'paediatric', 'other'].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
              <label className="field"><span>Floor</span><input value={wardForm.floor} onChange={(e) => setWardForm({ ...wardForm, floor: e.target.value })} placeholder="Ground floor" /></label>
            </div>
            <label className="field"><span>Description</span><textarea value={wardForm.description} onChange={(e) => setWardForm({ ...wardForm, description: e.target.value })} /></label>
            <div className="quick">
              <button className="btn btn--primary" disabled={busy} type="submit">{editingWard ? 'Save ward' : 'Create ward'}</button>
              {editingWard && <button className="btn" type="button" onClick={() => { setEditingWard(null); setWardForm(emptyWard); }}>Cancel</button>}
            </div>
          </form>
          <section className="card">
            <h3>Existing wards</h3>
            <Table rows={wards} columns={[
              { key: 'name', header: 'Ward' }, { key: 'code', header: 'Code' }, { key: 'type', header: 'Type' },
              { key: 'floor', header: 'Floor' }, { key: 'totalBeds', header: 'Beds' },
              { key: 'actions', header: 'Actions', render: (w) => <div className="quick"><button className="btn btn--sm" onClick={() => { setWardForm({ name: w.name, code: w.code, type: w.type, floor: w.floor || '', description: w.description || '' }); setEditingWard(w._id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button><button className="btn btn--sm btn--danger" onClick={() => removeWard(w)}>Delete</button></div> },
            ]} empty="No wards yet." />
          </section>
        </div>
      )}

      {tab === 'beds' && (
        <div className="stack">
          <form className="card" onSubmit={saveBed}>
            <h3>{editingBed ? 'Edit bed' : 'Add new bed'}</h3>
            <div className="bedward-grid">
              <label className="field"><span>Bed number *</span><input required value={bedForm.bedNumber} onChange={(e) => setBedForm({ ...bedForm, bedNumber: e.target.value.toUpperCase() })} placeholder="e.g. A-101" /></label>
              <label className="field"><span>Ward *</span><select required value={bedForm.wardId} disabled={!!editingBed} onChange={(e) => setBedForm({ ...bedForm, wardId: e.target.value })}><option value="">Select ward</option>{wards.map((w) => <option key={w._id} value={w._id}>{w.name} ({w.code})</option>)}</select></label>
              <label className="field"><span>Bed type</span><select value={bedForm.type} onChange={(e) => setBedForm({ ...bedForm, type: e.target.value })}>{['standard', 'icu', 'electric', 'paediatric', 'other'].map((v) => <option key={v}>{v}</option>)}</select></label>
            </div>
            <label className="field"><span>Notes</span><input value={bedForm.notes} onChange={(e) => setBedForm({ ...bedForm, notes: e.target.value })} /></label>
            {editingBed && <label className="field"><span>Bed status</span><select value={bedForm.status || 'available'} onChange={(e) => setBedForm({ ...bedForm, status: e.target.value })}><option value="available">Available</option><option value="maintenance">Maintenance</option></select></label>}
            <div className="quick"><button className="btn btn--primary" disabled={busy} type="submit">{editingBed ? 'Save bed' : 'Create bed'}</button>{editingBed && <button className="btn" type="button" onClick={() => { setEditingBed(null); setBedForm(emptyBed); }}>Cancel</button>}</div>
          </form>
          <section className="card">
            <div className="page__head"><h3>Bed list</h3><select aria-label="Filter beds" value={bedFilter} onChange={(e) => setBedFilter(e.target.value)}><option value="all">All statuses</option><option value="available">Available</option><option value="occupied">Occupied</option><option value="maintenance">Maintenance</option></select></div>
            <Table rows={filteredBeds} columns={[
              { key: 'bedNumber', header: 'Bed' }, { key: 'wardId', header: 'Ward', render: (b) => b.wardId?.name || '—' },
              { key: 'type', header: 'Type' }, { key: 'status', header: 'Status', render: (b) => <StatusBadge status={b.status} /> },
              { key: 'actions', header: 'Actions', render: (b) => <div className="quick"><button className="btn btn--sm" disabled={b.status === 'occupied'} onClick={() => { setBedForm({ bedNumber: b.bedNumber, wardId: b.wardId?._id || b.wardId, type: b.type, notes: b.notes || '', status: b.status }); setEditingBed(b._id); }}>Edit</button><button className="btn btn--sm btn--danger" disabled={b.status === 'occupied'} onClick={() => removeBed(b)}>Deactivate</button></div> },
            ]} empty="No beds match this filter." />
          </section>
        </div>
      )}

      {/* {tab === 'new-admission' && (
        <form className="card" onSubmit={admitPatient}>
          <h3>Admit a patient</h3>
          <p className="muted">Only available beds can be assigned. A patient can have only one active admission.</p>
          <div className="bedward-grid">
            <label className="field"><span>Patient *</span><select required value={admissionForm.patientId} onChange={(e) => setAdmissionForm({ ...admissionForm, patientId: e.target.value })}><option value="">Select patient</option>{patients.map((p) => <option key={p._id} value={p._id}>{displayName(p)}</option>)}</select></label>
            <label className="field"><span>Attending doctor *</span><select required value={admissionForm.doctorId} onChange={(e) => setAdmissionForm({ ...admissionForm, doctorId: e.target.value })}><option value="">Select doctor</option>{doctors.map((d) => <option key={d._id} value={d._id}>{displayName(d)} — {d.specialization}</option>)}</select></label>
            <label className="field"><span>Available bed *</span><select required value={admissionForm.bedId} onChange={(e) => setAdmissionForm({ ...admissionForm, bedId: e.target.value })}><option value="">Select bed</option>{availableBeds.map((b) => <option key={b._id} value={b._id}>{b.bedNumber} — {b.wardId?.name || 'Ward'}</option>)}</select></label>
            <label className="field"><span>Admission date *</span><input required type="datetime-local" value={admissionForm.admissionDate} onChange={(e) => setAdmissionForm({ ...admissionForm, admissionDate: e.target.value })} /></label>
          </div>
          <label className="field"><span>Admission reason *</span><textarea required minLength="3" value={admissionForm.admissionReason} onChange={(e) => setAdmissionForm({ ...admissionForm, admissionReason: e.target.value })} placeholder="Reason for admission" /></label>
          <button className="btn btn--primary" disabled={busy || !availableBeds.length} type="submit">Admit patient and allocate bed</button>
          {!availableBeds.length && <p className="muted">There are currently no available beds.</p>}
        </form>
      )} */}

      {/* {tab === 'admissions' && (
        <div className="stack">
        {transferAdmission && <form className="card" onSubmit={transferPatient}>
          <h3>Transfer {displayName(transferAdmission.patientId)}</h3>
          <label className="field"><span>Destination bed *</span><select required value={transferBedId} onChange={(e) => setTransferBedId(e.target.value)}><option value="">Select available bed</option>{availableBeds.filter((b) => String(b._id) !== String(transferAdmission.bedId?._id || transferAdmission.bedId)).map((b) => <option key={b._id} value={b._id}>{b.bedNumber} — {b.wardId?.name || 'Ward'}</option>)}</select></label>
          <label className="field"><span>Transfer reason</span><input value={transferReason} onChange={(e) => setTransferReason(e.target.value)} /></label>
          <div className="quick"><button className="btn btn--primary" disabled={busy || !transferBedId}>Confirm transfer</button><button className="btn" type="button" onClick={() => setTransferAdmission(null)}>Cancel</button></div>
        </form>}
        <section className="card">
          <h3>Patient admissions</h3>
          <Table rows={admissions} columns={[
            { key: 'patientId', header: 'Patient', render: (a) => displayName(a.patientId) },
            { key: 'doctorId', header: 'Doctor', render: (a) => displayName(a.doctorId) },
            { key: 'wardId', header: 'Ward', render: (a) => a.wardId?.name || '—' },
            { key: 'bedId', header: 'Bed', render: (a) => a.bedId?.bedNumber || '—' },
            { key: 'admissionDate', header: 'Admitted', render: (a) => date(a.admissionDate) },
            { key: 'status', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
            { key: 'actions', header: 'Actions', render: (a) => a.status === 'admitted' ? <div className="quick"><button className="btn btn--sm" onClick={() => { setTransferAdmission(a); setTransferBedId(''); setTransferReason(''); }}>Transfer</button><button className="btn btn--sm btn--primary" onClick={() => discharge(a)}>Discharge</button></div> : <span className="muted">{date(a.dischargeDate)}</span> },
          ]} empty="No admission records found." />
        </section>
        </div>
      )} */}
    </div>
  );
}
