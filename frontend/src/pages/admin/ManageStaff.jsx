import { useCallback, useState } from 'react';
import { staffApi } from '../../api/staff.api';
import { departmentApi } from '../../api/doctor.api';
import { useFetch } from '../../hooks/useFetch';
import Table from '../../components/common/Table.jsx';
import Modal from '../../components/common/Modal.jsx';
import { useToast } from '../../components/common/Toast.jsx';

export const STAFF_ROLES = [
  'nurse', 'receptionist', 'lab_technician', 'pharmacist',
  'ward_boy', 'accountant', 'security', 'housekeeping', 'other',
];
export const roleLabel = (r) => String(r || '').replace(/_/g, ' ');

const BLANK = {
  name: '', employeeCode: '', staffRole: 'nurse', departmentId: '',
  email: '', phone: '', shiftStart: '09:00', shiftEnd: '17:00',
};

export default function ManageStaff() {
  const toast = useToast();
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState(null); // staff | 'new' | null
  const [form, setForm] = useState(BLANK);
  const [busy, setBusy] = useState(false);

  const fetcher = useCallback(
    () => staffApi.list({
      limit: 100,
      ...(roleFilter ? { staffRole: roleFilter } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(showInactive ? { includeInactive: 'true' } : {}),
    }),
    [roleFilter, search, showInactive]
  );
  const { data, loading, error, refetch } = useFetch(fetcher, [roleFilter, search, showInactive]);
  const { data: departments } = useFetch(useCallback(() => departmentApi.list({ limit: 100 }), []), []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function openNew() {
    setForm(BLANK);
    setEditing('new');
  }

  function openEdit(s) {
    setForm({
      name: s.name,
      employeeCode: s.employeeCode,
      staffRole: s.staffRole,
      departmentId: s.departmentId?._id || '',
      email: s.email || '',
      phone: s.phone || '',
      shiftStart: s.shiftStart,
      shiftEnd: s.shiftEnd,
    });
    setEditing(s);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const isNew = editing === 'new';
    const payload = {
      name: form.name,
      staffRole: form.staffRole,
      shiftStart: form.shiftStart,
      shiftEnd: form.shiftEnd,
      ...(form.employeeCode ? { employeeCode: form.employeeCode } : {}),
      ...(form.departmentId ? { departmentId: form.departmentId } : {}),
      ...(form.email ? { email: form.email } : {}),
      ...(form.phone ? { phone: form.phone } : {}),
    };
    try {
      if (isNew) await staffApi.create(payload);
      else await staffApi.update(editing._id, payload);
      toast.success(isNew ? 'Staff member added' : 'Staff member updated');
      setEditing(null);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(s) {
    try {
      const { data: result } = await staffApi.remove(s._id);
      toast.success(result.deleted ? 'Staff member deleted' : result.reason);
      refetch();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function reactivate(s) {
    try {
      await staffApi.update(s._id, { isActive: true });
      toast.success('Staff member reactivated');
      refetch();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const columns = [
    { key: 'name', header: 'Name', render: (s) => (
      <div>
        <strong>{s.name}</strong>
        {!s.isActive && <span className="badge badge--cancelled">inactive</span>}
        <div className="muted">{s.employeeCode}</div>
      </div>
    ) },
    { key: 'staffRole', header: 'Role', render: (s) => <span className="badge badge--role">{roleLabel(s.staffRole)}</span> },
    { key: 'department', header: 'Department', render: (s) => s.departmentId?.name || '—' },
    { key: 'contact', header: 'Contact', render: (s) => (
      <div>{s.phone || '—'}<div className="muted">{s.email}</div></div>
    ) },
    { key: 'shift', header: 'Shift (UTC)', render: (s) => `${s.shiftStart}–${s.shiftEnd}` },
    { key: 'actions', header: '', render: (s) => (
      <div className="row-gap">
        <button className="btn btn--ghost btn--sm" onClick={() => openEdit(s)}>Edit</button>
        {s.isActive
          ? <button className="btn btn--danger btn--sm" onClick={() => remove(s)}>Remove</button>
          : <button className="btn btn--ghost btn--sm" onClick={() => reactivate(s)}>Reactivate</button>}
      </div>
    ) },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Staff</h2>
          <p className="muted">Nurses, front-desk, lab and support staff. Staff with attendance history are deactivated rather than deleted.</p>
        </div>
        <button className="btn btn--primary" onClick={openNew}>+ Add staff</button>
      </header>

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search name, code or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
          <option value="">All roles</option>
          {STAFF_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
        </select>
        <label className="row-gap">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Show inactive
        </label>
      </div>

      <Table columns={columns} rows={data} loading={loading} error={error} empty="No staff found." />

      <Modal
        open={Boolean(editing)}
        title={editing === 'new' ? 'New staff member' : `Edit ${editing?.name || ''}`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn btn--primary" form="staff-form" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </>
        }
      >
        <form id="staff-form" onSubmit={save}>
          <label className="field"><span>Name *</span><input required minLength={2} value={form.name} onChange={set('name')} /></label>
          <div className="grid-2">
            <label className="field"><span>Role *</span>
              <select value={form.staffRole} onChange={set('staffRole')}>
                {STAFF_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
              </select>
            </label>
            <label className="field"><span>Employee code</span>
              <input value={form.employeeCode} onChange={set('employeeCode')} placeholder="Auto-generated if blank" />
            </label>
          </div>
          <label className="field"><span>Department</span>
            <select value={form.departmentId} onChange={set('departmentId')}>
              <option value="">— none —</option>
              {(departments || []).map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </select>
          </label>
          <div className="grid-2">
            <label className="field"><span>Phone</span><input value={form.phone} onChange={set('phone')} /></label>
            <label className="field"><span>Email</span><input type="email" value={form.email} onChange={set('email')} /></label>
          </div>
          <div className="grid-2">
            <label className="field"><span>Shift start (UTC)</span><input type="time" required value={form.shiftStart} onChange={set('shiftStart')} /></label>
            <label className="field"><span>Shift end (UTC)</span><input type="time" required value={form.shiftEnd} onChange={set('shiftEnd')} /></label>
          </div>
        </form>
      </Modal>
    </div>
  );
}
