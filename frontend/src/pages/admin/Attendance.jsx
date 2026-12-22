import { useCallback, useState } from 'react';
import { attendanceApi } from '../../api/staff.api';
import { useFetch } from '../../hooks/useFetch';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import Modal from '../../components/common/Modal.jsx';
import Loader from '../../components/common/Loader.jsx';
import { useToast } from '../../components/common/Toast.jsx';
import { addDaysKey, formatDate, toDateKey, toTimeKey } from '../../utils/datetime';
import { roleLabel } from './ManageStaff.jsx';

const STATUSES = ['present', 'late', 'half_day', 'absent', 'on_leave'];
const TABS = ['daily', 'report'];

const hours = (mins) => (mins ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m` : '—');
const clock = (v) => (v ? toTimeKey(v) : '—');
const monthStart = (key) => `${key.slice(0, 7)}-01`;

export default function Attendance() {
  const toast = useToast();
  const today = toDateKey();
  const [tab, setTab] = useState('daily');

  /* ------------------------------- daily ------------------------------- */
  const [date, setDate] = useState(today);
  const [editing, setEditing] = useState(null); // sheet row
  const [form, setForm] = useState({ status: 'present', checkInTime: '', checkOutTime: '', notes: '' });
  const [busy, setBusy] = useState(false);

  const daily = useFetch(useCallback(() => attendanceApi.daily({ date }), [date]), [date]);
  const sheet = daily.data;
  const isToday = date === today;

  async function run(action, okMsg) {
    try {
      await action();
      if (okMsg) toast.success(okMsg);
      daily.refetch();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const checkIn = (row) => run(() => attendanceApi.checkIn(row.staff._id), `${row.staff.name} checked in`);
  const checkOut = (row) => run(() => attendanceApi.checkOut(row.staff._id), `${row.staff.name} checked out`);

  function markAllUnmarked(status) {
    const ids = (sheet?.rows || []).filter((r) => !r.attendance).map((r) => r.staff._id);
    if (!ids.length) return;
    run(async () => {
      const { data } = await attendanceApi.bulk({ date, status, staffIds: ids });
      toast.success(`${data.created} marked ${status.replace('_', ' ')}`);
    });
  }

  function openEdit(row) {
    const a = row.attendance;
    setForm({
      status: a?.status || 'present',
      checkInTime: a?.checkIn ? toTimeKey(a.checkIn) : '',
      checkOutTime: a?.checkOut ? toTimeKey(a.checkOut) : '',
      notes: a?.notes || '',
    });
    setEditing(row);
  }

  async function saveEdit(e) {
    e.preventDefault();
    setBusy(true);
    const timed = form.status !== 'absent' && form.status !== 'on_leave';
    try {
      await attendanceApi.mark({
        staffId: editing.staff._id,
        date,
        status: form.status,
        notes: form.notes || undefined,
        ...(timed && form.checkInTime ? { checkInTime: form.checkInTime } : {}),
        ...(timed && form.checkOutTime ? { checkOutTime: form.checkOutTime } : {}),
      });
      toast.success('Attendance saved');
      setEditing(null);
      daily.refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const dailyColumns = [
    { key: 'name', header: 'Staff', render: (r) => (
      <div><strong>{r.staff.name}</strong>
        <div className="muted">{r.staff.employeeCode} · {roleLabel(r.staff.staffRole)}</div></div>
    ) },
    { key: 'shift', header: 'Shift', render: (r) => `${r.staff.shiftStart}–${r.staff.shiftEnd}` },
    { key: 'status', header: 'Status', render: (r) => (r.attendance
      ? <StatusBadge status={r.attendance.status} />
      : <span className="muted">not marked</span>) },
    { key: 'in', header: 'In', render: (r) => clock(r.attendance?.checkIn) },
    { key: 'out', header: 'Out', render: (r) => clock(r.attendance?.checkOut) },
    { key: 'worked', header: 'Worked', render: (r) => hours(r.attendance?.workedMinutes) },
    { key: 'actions', header: '', render: (r) => {
      const a = r.attendance;
      return (
        <div className="row-gap">
          {isToday && !a?.checkIn && a?.status !== 'on_leave' && (
            <button className="btn btn--primary btn--sm" onClick={() => checkIn(r)}>Check in</button>
          )}
          {isToday && a?.checkIn && !a.checkOut && (
            <button className="btn btn--ghost btn--sm" onClick={() => checkOut(r)}>Check out</button>
          )}
          <button className="btn btn--ghost btn--sm" onClick={() => openEdit(r)}>{a ? 'Edit' : 'Mark'}</button>
        </div>
      );
    } },
  ];

  /* ------------------------------- report ------------------------------ */
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const report = useFetch(useCallback(() => attendanceApi.summary(from, to), [from, to]), [from, to], { enabled: tab === 'report' && from <= to });

  const reportColumns = [
    { key: 'name', header: 'Staff', render: (r) => (
      <div><strong>{r.staff.name}</strong><div className="muted">{r.staff.employeeCode} · {roleLabel(r.staff.staffRole)}</div></div>
    ) },
    { key: 'present', header: 'Present', render: (r) => r.summary.present },
    { key: 'late', header: 'Late', render: (r) => r.summary.late },
    { key: 'half', header: 'Half day', render: (r) => r.summary.half_day },
    { key: 'absent', header: 'Absent', render: (r) => r.summary.absent },
    { key: 'leave', header: 'Leave', render: (r) => r.summary.on_leave },
    { key: 'hours', header: 'Hours', render: (r) => hours(r.summary.totalMinutes) },
    { key: 'rate', header: 'Attendance', render: (r) => (r.summary.attendanceRate == null ? '—' : `${r.summary.attendanceRate}%`) },
  ];

  const t = sheet?.totals;

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Staff attendance</h2>
          <p className="muted">Late means checking in more than 15 minutes after shift start. A short day is recorded as half day on check-out.</p>
        </div>
      </header>

      <div className="tabs">
        {TABS.map((k) => (
          <button key={k} className={`tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)}>
            {k === 'daily' ? 'Daily sheet' : 'Report'}
          </button>
        ))}
      </div>

      {tab === 'daily' && (
        <>
          <div className="toolbar">
            <button className="btn btn--ghost btn--sm" onClick={() => setDate(addDaysKey(date, -1))}>←</button>
            <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <button className="btn btn--ghost btn--sm" disabled={isToday} onClick={() => setDate(addDaysKey(date, 1))}>→</button>
            <span className="muted">{formatDate(date)}</span>
            {t?.unmarked > 0 && (
              <div className="row-gap">
                <button className="btn btn--ghost btn--sm" onClick={() => markAllUnmarked('present')}>Mark {t.unmarked} unmarked present</button>
                <button className="btn btn--ghost btn--sm" onClick={() => markAllUnmarked('absent')}>…absent</button>
              </div>
            )}
          </div>

          {t && (
            <div className="stat-row">
              <div className="stat"><span>Present</span><strong>{t.present + t.late + t.half_day}</strong></div>
              <div className="stat stat--warn"><span>Late</span><strong>{t.late}</strong></div>
              <div className="stat"><span>Absent</span><strong>{t.absent}</strong></div>
              <div className="stat"><span>On leave</span><strong>{t.on_leave}</strong></div>
              <div className="stat"><span>Not marked</span><strong>{t.unmarked}</strong></div>
            </div>
          )}

          <Table
            columns={dailyColumns}
            rows={sheet?.rows}
            rowKey={(r) => r.staff._id}
            loading={daily.loading}
            error={daily.error}
            empty="No active staff. Add staff members first."
          />
        </>
      )}

      {tab === 'report' && (
        <>
          <div className="toolbar">
            <label className="row-gap">From <input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
            <label className="row-gap">To <input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
          </div>
          {report.loading && !report.data ? <Loader /> : (
            <Table
              columns={reportColumns}
              rows={report.data?.rows}
              rowKey={(r) => r.staff._id}
              loading={false}
              error={report.error}
              empty="No staff to report on."
            />
          )}
        </>
      )}

      <Modal
        open={Boolean(editing)}
        title={editing ? `${editing.staff.name} · ${formatDate(date)}` : ''}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn btn--primary" form="att-form" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </>
        }
      >
        <form id="att-form" onSubmit={saveEdit}>
          <label className="field"><span>Status</span>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
            </select>
          </label>
          {form.status !== 'absent' && form.status !== 'on_leave' && (
            <div className="grid-2">
              <label className="field"><span>Check-in (UTC)</span>
                <input type="time" value={form.checkInTime} onChange={(e) => setForm({ ...form, checkInTime: e.target.value })} /></label>
              <label className="field"><span>Check-out (UTC)</span>
                <input type="time" value={form.checkOutTime} onChange={(e) => setForm({ ...form, checkOutTime: e.target.value })} /></label>
            </div>
          )}
          <label className="field"><span>Notes</span>
            <textarea rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </form>
      </Modal>
    </div>
  );
}
