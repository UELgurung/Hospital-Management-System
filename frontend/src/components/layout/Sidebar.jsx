import { NavLink } from 'react-router-dom';
import { useRole } from '../../hooks/useRole';

/** Navigation differs per role — the routes themselves are gated by RoleRoute. */
const NAV = {
  admin: [
    { to: '/admin', label: 'Overview', icon: '▤', end: true },
    { to: '/admin/doctors', label: 'Doctors', icon: '🩺' },
    { to: '/admin/departments', label: 'Departments', icon: '🏥' },
    { to: '/admin/staff', label: 'Staff', icon: '👥' },
    { to: '/admin/attendance', label: 'Attendance', icon: '✅' },
    { to: '/admin/appointments', label: 'Appointments', icon: '🗓' },
    { to: '/admin/billing', label: 'Billing', icon: '₹' },
    { to: '/admin/pharmacy', label: 'Pharmacy', icon: '💊' },
    { to: '/admin/dispensing', label: 'Dispensing', icon: '🧾' },
    { to: '/admin/laboratory', label: 'Laboratory', icon: '🧪' },
    { to: '/admin/beds-wards', label: 'Beds & Wards', icon: '🛏️' },
    { to: '/admin/queue', label: 'Queue & tokens', icon: '🎫' },
    { to: '/admin/notifications', label: 'Notifications', icon: '🔔' },
  ],
  doctor: [
    { to: '/doctor', label: 'My appointments', icon: '🗓', end: true },
    { to: '/doctor/queue', label: 'My queue', icon: '🎫' },
    { to: '/doctor/availability', label: 'My availability', icon: '⏱' },
    { to: '/doctor/pharmacy', label: 'Pharmacy', icon: '💊' },
    { to: '/doctor/laboratory', label: 'Laboratory', icon: '🧪' },
    { to: '/doctor/notifications', label: 'Notifications', icon: '🔔' },
  ],
  patient: [
    { to: '/patient', label: 'My appointments', icon: '🗓', end: true },
    { to: '/patient/book', label: 'Book appointment', icon: '＋' },
    { to: '/patient/queue', label: 'Queue & token', icon: '🎫' },
    { to: '/patient/records', label: 'My records', icon: '📋' },
    { to: '/patient/invoices', label: 'My invoices', icon: '₹' },
    { to: '/patient/pharmacy', label: 'My medicines', icon: '💊' },
    { to: '/patient/lab', label: 'Lab reports', icon: '🧪' },
    { to: '/patient/notifications', label: 'Notifications', icon: '🔔' },
  ],
};

export default function Sidebar({ open, onNavigate }) {
  const { role } = useRole();
  const links = NAV[role] || [];

  return (
    <aside className={`sidebar sidebar--${role}${open ? ' sidebar--open' : ''}`}>
      <nav>
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            onClick={onNavigate}
            className={({ isActive }) => `sidebar__link${isActive ? ' is-active' : ''}`}
          >
            <span className="sidebar__icon" aria-hidden="true">{l.icon}</span>
            {l.label}
          </NavLink>
        ))}
      </nav>
      <p className="sidebar__note">All times are shown in UTC.</p>
    </aside>
  );
}
