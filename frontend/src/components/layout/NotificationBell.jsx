import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { notificationsApi, pingInbox } from '../../api/notifications.api';
import { useRole } from '../../hooks/useRole';
import { formatDateTime } from '../../utils/datetime';

const POLL_MS = 30_000;

export default function NotificationBell() {
  const { homePath } = useRole();
  const inboxPath = `${homePath.replace(/\/$/, '')}/notifications`;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const [{ data: unread }, { data: list }] = await Promise.all([
        notificationsApi.unreadCount(),
        notificationsApi.list({ limit: 8 }),
      ]);
      setCount(unread?.count ?? 0);
      setItems(list || []);
    } catch {
      /* bell is non-critical — a 401 is handled by axiosClient */
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, POLL_MS);
    window.addEventListener('hms:inbox', refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener('hms:inbox', refresh);
    };
  }, [refresh]);

  useEffect(() => {
    function onDocClick(e) {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  async function openItem(item) {
    if (!item.readAt) {
      await notificationsApi.markRead(item._id).catch(() => {});
      pingInbox();
    }
    setOpen(false);
    navigate(item.link || inboxPath);
    refresh();
  }

  async function markAll() {
    setBusy(true);
    try {
      await notificationsApi.markAllRead();
      pingInbox();
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notify-bell" ref={wrapRef}>
      <button
        type="button"
        className="icon-btn notify-bell__btn"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) refresh();
        }}
      >
        <span aria-hidden="true">🔔</span>
        {count > 0 && <span className="notify-bell__badge">{count > 99 ? '99+' : count}</span>}
      </button>

      {open && (
        <div className="notify-panel" role="menu">
          <header className="notify-panel__head">
            <strong>Notifications</strong>
            <span className="notify-panel__actions">
              {count > 0 && (
                <button type="button" className="linkish" onClick={markAll} disabled={busy}>
                  {busy ? 'Updating…' : 'Mark all read'}
                </button>
              )}
              <Link to={inboxPath} onClick={() => setOpen(false)}>View all</Link>
            </span>
          </header>
          {items.length === 0 && <p className="empty-box">No notifications yet.</p>}
          <ul className="notify-panel__list">
            {items.map((n) => (
              <li key={n._id}>
                <button
                  type="button"
                  className={`notify-panel__item${n.readAt ? '' : ' is-unread'}${n.priority === 'high' ? ' is-high' : ''}`}
                  onClick={() => openItem(n)}
                >
                  <span className="notify-panel__title">{n.title}</span>
                  <span className="muted">{n.body}</span>
                  <span className="notify-panel__meta">
                    {n.priority === 'high' ? 'High · ' : ''}
                    {formatDateTime(n.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
