import { useCallback } from 'react';
import { pharmacyApi } from '../../api/pharmacy.api';
import { useFetch } from '../../hooks/useFetch';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import { currency, formatDateTime } from '../../utils/datetime';

export default function DoctorPharmacy() {
  const { data: queue, loading: qLoading, error: qError } = useFetch(
    useCallback(() => pharmacyApi.queue({ limit: 50 }), []),
    []
  );
  const { data: dispenses, loading, error } = useFetch(
    useCallback(() => pharmacyApi.listDispenses({ limit: 50 }), []),
    []
  );

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Pharmacy</h2>
          <p className="muted">Prescriptions you wrote that are still waiting, and what the pharmacy has already dispensed.</p>
        </div>
      </header>

      <h3>Waiting to be filled</h3>
      <Table
        columns={[
          { key: 'patient', header: 'Patient', render: (r) => r.patientId?.userId?.name || '—' },
          { key: 'meds', header: 'Medicines', render: (r) => (r.medicines || []).map((m) => `${m.name} ${m.dosage}`).join(', ') },
          { key: 'when', header: 'Issued', render: (r) => formatDateTime(r.issuedAt) },
        ]}
        rows={queue}
        loading={qLoading}
        error={qError}
        empty="Every prescription has been dispensed."
      />

      <h3>Dispensed</h3>
      <Table
        columns={[
          { key: 'n', header: 'Dispense', render: (r) => <code>{r.dispenseNumber}</code> },
          { key: 'patient', header: 'Patient', render: (r) => r.patientId?.userId?.name || '—' },
          { key: 'items', header: 'Items', render: (r) => r.items.map((i) => `${i.name} ×${i.quantity}`).join(', ') },
          { key: 'total', header: 'Total', render: (r) => currency(r.totalAmount) },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
        ]}
        rows={dispenses}
        loading={loading}
        error={error}
        empty="Nothing dispensed against your prescriptions yet."
      />
    </div>
  );
}
