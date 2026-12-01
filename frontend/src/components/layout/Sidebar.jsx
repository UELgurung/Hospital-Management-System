import { NavLink } from 'react-router-dom';
import { useRole } from '../../hooks/useRole';

/** Navigation differs per role — the routes themselves are gated by RoleRoute. */
const NAV = {
  admin: [
    { to: '/admin', label: 'Overview', icon: '▤', end: true },
    { to: '/admin/doctors', label: 'Doctors', icon: '🩺' },
    { to: '/admin/departments', label: 'Departments', icon: '🏥' },
    { to: '/admin/appointments', label: 'Appointments', icon: '🗓' },
    { to: '/admin/billing', label: 'Billing', icon: '₹' },
<<<<<<< HEAD
    { to: '/admin/pharmacy', label: 'Pharmacy', icon: '💊' },
    { to: '/admin/dispensing', label: 'Dispensing', icon: '🧾' },
    { to: '/admin/laboratory', label: 'Laboratory', icon: '🧪' },
=======
>>>>>>> 3904e4f172c37eafb2ed9051468cc465944a537a
  ],
  doctor: [
    { to: '/doctor', label: 'My appointments', icon: '🗓', end: true },
    { to: '/doctor/availability', label: 'My availability', icon: '⏱' },
<<<<<<< HEAD
    { to: '/doctor/pharmacy', label: 'Pharmacy', icon: '💊' },
    { to: '/doctor/laboratory', label: 'Laboratory', icon: '🧪' },
=======
>>>>>>> 3904e4f172c37eafb2ed9051468cc465944a537a
  ],
  patient: [
    { to: '/patient', label: 'My appointments', icon: '🗓', end: true },
    { to: '/patient/book', label: 'Book appointment', icon: '＋' },
    { to: '/patient/records', label: 'My records', icon: '📋' },
    { to: '/patient/invoices', label: 'My invoices', icon: '₹' },
<<<<<<< HEAD
    { to: '/patient/pharmacy', label: 'My medicines', icon: '💊' },
    { to: '/patient/lab', label: 'Lab reports', icon: '🧪' },
=======
>>>>>>> 3904e4f172c37eafb2ed9051468cc465944a537a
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
