import { useCallback } from 'react';
import { pharmacyApi } from '../../api/pharmacy.api';
import { useFetch } from '../../hooks/useFetch';
import Table, { StatusBadge } from '../../components/common/Table.jsx';
import { currency, formatDate } from '../../utils/datetime';

export default function MyPharmacy() {
  const { data, loading, error } = useFetch(
    useCallback(() => pharmacyApi.listDispenses({ limit: 50 }), []),
    []
  );

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>My medicines</h2>
          <p className="muted">What the pharmacy has dispensed for you.</p>
        </div>
      </header>
      <Table
        columns={[
          { key: 'n', header: 'Dispense', render: (r) => <code>{r.dispenseNumber}</code> },
          { key: 'items', header: 'Medicines', render: (r) => r.items.map((i) => (
            <div key={`${i.medicineId}-${i.name}`}>{i.name} {i.strength} × {i.quantity}</div>
          )) },
          { key: 'total', header: 'Amount', render: (r) => currency(r.totalAmount) },
          { key: 'when', header: 'Date', render: (r) => formatDate(r.createdAt) },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
        ]}
        rows={data}
        loading={loading}
        error={error}
        empty="No medicines dispensed yet."
      />
    </div>
  );
}
