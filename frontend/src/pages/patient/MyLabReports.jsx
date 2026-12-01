import { useCallback } from 'react';
import { labApi } from '../../api/lab.api';
import { useFetch } from '../../hooks/useFetch';
import Loader from '../../components/common/Loader.jsx';
import { StatusBadge } from '../../components/common/Table.jsx';
import { currency, formatDateTime } from '../../utils/datetime';

export default function MyLabReports() {
  const { data, loading, error } = useFetch(
    useCallback(() => labApi.listOrders({ limit: 50 }), []),
    []
  );

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h2>Lab reports</h2>
          <p className="muted">Orders your doctor has requested, including results once the lab completes them.</p>
        </div>
      </header>

      {loading && <Loader />}
      {error && <p className="error-box">{error.message}</p>}
      {!loading && !error && data?.length === 0 && <p className="empty-box">No lab orders yet.</p>}

      <div className="stack">
        {(data || []).map((order) => (
          <article key={order._id} className="card stack">
            <div className="record__head">
              <div>
                <h3>{order.orderNumber}</h3>
                <p className="muted">
                  {order.doctorId?.userId?.name || 'Doctor'} · {formatDateTime(order.orderedAt)} · {currency(order.totalAmount)}
                </p>
              </div>
              <div className="row-gap">
                <StatusBadge status={order.priority} />
                <StatusBadge status={order.status} />
              </div>
            </div>
            {order.clinicalNotes && <p>{order.clinicalNotes}</p>}
            <ul className="rx__list">
              {order.tests.map((t) => (
                <li key={t._id}>
                  <strong>{t.name}</strong>
                  {t.resultValue
                    ? <> — {t.resultValue} {t.unit || ''} {t.flag && t.flag !== 'unspecified' && <StatusBadge status={t.flag} />}</>
                    : ' — result pending'}
                  {t.normalRange && <span className="muted"> (ref {t.normalRange})</span>}
                  {t.remarks && <div className="muted">{t.remarks}</div>}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
