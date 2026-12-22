import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationsApi, pingInbox } from '../api/notifications.api';
import { useFetch } from '../hooks/useFetch';
import { useRole } from '../hooks/useRole';
import { useToast } from '../components/common/Toast.jsx';
import Table, { StatusBadge } from '../components/common/Table.jsx';
import { formatDateTime } from '../utils/datetime';

const TYPE_FILTERS = [
  'all',
  'APPOINTMENT_BOOKED',
  'APPOINTMENT_CANCELLED',
  'APPOINTMENT_COMPLETED',
  'APPOINTMENT_REMINDER',
  'INVOICE_GENERATED',
  'INVOICE_PAYMENT',
  'INVOICE_VOIDED',
  'QUEUE_TOKEN_ISSUED',
  'QUEUE_TOKEN_CALLED',
];

function typeLabel(type) {
  return String(type || '').replace(/_/g, ' ').toLowerCase();
}

export default function Notifications() {
  const toast = useToast();
  const navigate = useNavigate();
  const { isAdmin } = useRole();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [type, setType] = useState('all');
  const [priority, setPriority] = useState('all');
  const [scope, setScope] = useState('mine');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState({ email: true, reminders: true });

  const hospitalWide = isAdmin && scope === 'all';

  const fetcher = useCallback(
    () => {
      const params = {
        page,
        limit: 20,
        ...(unreadOnly ? { unread: 'true' } : {}),
        ...(type === 'all' ? {} : { type }),
        ...(priority === 'all' ? {} : { priority }),
      };
      return hospitalWide ? notificationsApi.listAll(params) : notificationsApi.list(params);
    },
    [hospitalWide, unreadOnly, type, priority, page]
  );

  const { data, meta, loading, error, refetch } = useFetch(fetcher, [hospitalWide, unreadOnly, type, priority, page]);
  const rows = data || [];

  useEffect(() => { setPage(1); }, [unreadOnly, type, priority, scope]);

  useEffect(() => {
    notificationsApi.preferences()
      .then(({ data: next }) => setPrefs(next || { email: true, reminders: true }))
      .catch(() => {});
  }, []);

  async function afterChange() {
    pingInbox();
    refetch();
  }

  async function markOne(row) {
    try {
      await notificationsApi.markRead(row._id);
      await afterChange();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function markUnread(row) {
    try {
      await notificationsApi.markUnread(row._id);
      await afterChange();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function markAll() {
    setBusy(true);
    try {
      const { data: result } = await notificationsApi.markAllRead();
      toast.success(result?.updated ? `Marked ${result.updated} as read` : 'Inbox is already clear');
      await afterChange();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function open(row) {
    if (!row.readAt && !hospitalWide) {
      await notificationsApi.markRead(row._id).catch(() => {});
      pingInbox();
    }
    if (!hospitalWide && row.link) navigate(row.link);
  }

  async function savePref(patch) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      const { data: saved } = await notificationsApi.updatePreferences(patch);
      setPrefs(saved);
      toast.success('Notification preferences saved');
    } catch (err) {
      toast.error(err.message);
      const { data: current } = await notificationsApi.preferences().catch(() => ({ data: prefs }));
      if (current) setPrefs(current);
    }
  }

  const columns = [
    {
      key: 'title',
      header: 'Notification',
      render: (r) => (
        <div className={`notify-row${r.readAt ? '' : ' notify-row--unread'}`}>
          <strong>{r.title}</strong>
          <p className="muted">{r.body}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Event',
      render: (r) => <StatusBadge status={r.type} />,
    },
    {
      key: 'priority',
      header: 'Priority',
      render: (r) => <StatusBadge status={r.priority || 'normal'} />,
    },
    ...(hospitalWide
      ? [{
          key: 'recipient',
          header: 'To',
          render: (r) => r.recipientUserId?.name
            ? `${r.recipientUserId.name} (${r.recipientRole})`
            : r.recipientRole,
        }]
      : []),
    {
      key: 'email',
      header: 'Email',
      render: (r) => <StatusBadge status={r.email?.status || 'pending'} />,
    },
    {
      key: 'createdAt',
      header: 'When',
      render: (r) => formatDateTime(r.createdAt),
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <div className="row-actions">
          <button className="btn btn--ghost btn--sm" onClick={() => open(r)}>Open</button>
          {!hospitalWide && !r.readAt && (
            <button className="btn btn--ghost btn--sm" onClick={() => markOne(r)}>Mark read</button>
          )}
          {!hospitalWide && r.readAt && (
            <button className="btn btn--ghost btn--sm" onClick={() => markUnread(r)}>Mark unread</button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Notifications</h2>
          <p className="muted">
            Appointment and billing events land in your inbox and, unless you opt out, are emailed too.
          </p>
        </div>
        {!hospitalWide && (
          <button className="btn btn--ghost" onClick={markAll} disabled={busy}>
            {busy ? 'Updating…' : 'Mark all read'}
          </button>
        )}
      </header>

      <div className="notify-prefs">
        <label className="field field--inline">
          <input
            type="checkbox"
            checked={prefs.email}
            onChange={(e) => savePref({ email: e.target.checked })}
          />
          <span>Email copies</span>
        </label>
        <label className="field field--inline">
          <input
            type="checkbox"
            checked={prefs.reminders}
            onChange={(e) => savePref({ reminders: e.target.checked })}
          />
          <span>Appointment reminders</span>
        </label>
      </div>

      <div className="toolbar">
        <label className="field field--inline">
          <span>Show</span>
          <select value={unreadOnly ? 'unread' : 'all'} onChange={(e) => setUnreadOnly(e.target.value === 'unread')}>
            <option value="all">All</option>
            <option value="unread">Unread only</option>
          </select>
        </label>
        <label className="field field--inline">
          <span>Event</span>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {TYPE_FILTERS.map((t) => (
              <option key={t} value={t}>{t === 'all' ? 'All events' : typeLabel(t)}</option>
            ))}
          </select>
        </label>
        <label className="field field--inline">
          <span>Priority</span>
          <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="all">All</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
        </label>
        {isAdmin && (
          <label className="field field--inline">
            <span>Scope</span>
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="mine">My inbox</option>
              <option value="all">Hospital-wide</option>
            </select>
          </label>
        )}
      </div>

      <Table
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        empty="No notifications yet."
      />

      {meta?.totalPages > 1 && (
        <div className="pager">
          <button className="btn btn--ghost btn--sm" disabled={!meta.hasPrev} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span className="muted">Page {meta.page} of {meta.totalPages}</span>
          <button className="btn btn--ghost btn--sm" disabled={!meta.hasNext} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
