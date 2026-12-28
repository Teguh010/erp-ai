'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmt } from '@/lib/costs';
import { Modal } from '@/components/ui';
import css from './style.module.css';
type Change = {
  id: number;
  changedAt: string;
  price: number;
  previous: number | null;
  actor: string;
  source: string;
  supplier?: string;
  purchaseId?: string;
  note?: string;
};
export default function History({
  id,
  kind,
  name,
}: {
  id: string;
  kind: 'product' | 'rate';
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const {
    data = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['price', kind, id],
    queryFn: () => api.costs<Change[]>('/history/' + kind + '/' + id),
    enabled: open,
  });
  const max = Math.max(1, ...data.map((r) => r.price));
  const points = data
    .slice()
    .reverse()
    .map((r, i) => [
      data.length === 1 ? 200 : 5 + (390 * i) / (data.length - 1),
      96 - (r.price / max) * 90,
    ]);
  return (
    <>
      <button
        type="button"
        className="cursor-pointer text-sm text-blue-700"
        onClick={() => setOpen(true)}
      >
        Riwayat
      </button>
      {open && (
        <Modal isOpen onClose={() => setOpen(false)} title={'Riwayat harga · ' + name}>
          <div className={css.page}>
            {!data.length ? (
              isError ? (
                'Gagal memuat riwayat'
              ) : isLoading ? (
                'Memuat…'
              ) : (
                'Belum ada riwayat harga.'
              )
            ) : (
              <>
                <p>Harga per satuan dari catatan terlama hingga terbaru</p>
                <svg viewBox="0 0 400 100" aria-label="Pergerakan harga">
                  <polyline points={points.join(' ')} stroke="#2563eb" strokeWidth="2" fill="none" />
                  {points.map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r="3" fill="#2563eb">
                      <title>{fmt(data[data.length - 1 - i].price)}</title>
                    </circle>
                  ))}
                </svg>
                <div className="overflow-auto">
                  <table>
                    <thead>
                      <tr>
                        {['Waktu WIB', 'Lama', 'Baru', 'Δ %', 'Pengguna', 'Sumber', 'Catatan'].map(
                          (x) => (
                            <th key={x}>{x}</th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {data.map((r) => (
                        <tr key={r.id}>
                          <td>
                            {new Date(r.changedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}
                          </td>
                          <td>{r.previous === null ? '—' : fmt(r.previous)}</td>
                          <td>{fmt(r.price)}</td>
                          <td>{r.previous ? fmt((r.price / r.previous - 1) * 100) : '—'}</td>
                          <td>{r.actor}</td>
                          <td>{[r.source, r.supplier, r.purchaseId].filter(Boolean).join(' · ')}</td>
                          <td>{r.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
