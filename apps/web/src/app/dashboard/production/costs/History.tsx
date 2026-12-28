'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { ChartNoAxesCombined } from 'lucide-react';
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
// Display only. These prices must never enter the lookup used by PO costs.
function samplePrices(source: string, prices: number[]): Change[] {
  return prices
    .map((price, i, values) => ({
      id: i,
      price,
      previous: values[i - 1] ?? null,
      changedAt: new Date(Date.UTC(2026, 6 + i, 1, 2)).toISOString(),
      actor: 'Simulasi',
      source,
    }))
    .reverse();
}
const emkl = {
  label: 'tarif EMKL per pack',
  unit: 'pack',
  rows: samplePrices('Contoh tarif EMKL', [400, 425, 450, 430, 475, 500]),
};
const flour = {
  label: 'harga Tepung Terigu per kg',
  unit: 'kg',
  rows: samplePrices('Contoh harga Tepung Terigu', [11000, 11500, 12000, 11400, 12500, 13000]),
};
const dateLabel = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: '2-digit',
  timeZone: 'Asia/Jakarta',
});
function Delta({ row }: { row: Change }) {
  if (!row.previous) return <>—</>;
  const diff = ((row.price - row.previous) * 100) / row.previous;
  return (
    <span className={diff > 0 ? 'text-amber-800' : diff < 0 ? 'text-emerald-700' : 'text-gray-600'}>
      {diff > 0 ? '+' : ''}
      {fmt(diff)}%
    </span>
  );
}
function Chart({ rows, unit }: { rows: Change[]; unit?: string }) {
  const sorted = rows.slice().reverse();
  const latest = rows[0];
  const low = rows.reduce((v, r) => Math.min(v, r.price), latest.price);
  const high = rows.reduce((v, r) => Math.max(v, r.price), latest.price);
  const padding = Math.max((high - low) * 0.15, high * 0.01, 0.01);
  const min = Math.max(0, low - padding),
    max = high + padding;
  const y = (p: number) => 125 - (110 * (p - min)) / (max - min);
  const points = sorted.map((r, i) => ({
    x: rows.length === 1 ? 280 : 92 + (384 * i) / (rows.length - 1),
    y: y(r.price),
    r,
  }));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p>Harga terakhir{unit ? ' per ' + unit : ''}</p>
          <strong className="text-xl">Rp{fmt(latest.price)}</strong>
        </div>
        <div className="text-right">
          <p>Perubahan terakhir</p>
          <b>
            <Delta row={latest} />
          </b>
        </div>
      </div>
      {rows.length === 1 ? (
        <p>Baru ada satu catatan. Grafik akan muncul setelah ada catatan berikutnya.</p>
      ) : (
        <svg
          role="img"
          aria-label="Harga dalam rupiah menurut urutan pencatatan, dari terlama ke terbaru"
          viewBox="0 0 490 158"
          className="w-full text-xs"
        >
          {[low, (low + high) / 2, high]
            .filter((p, i, a) => a.indexOf(p) === i)
            .map((p) => (
              <g key={p}>
                <text x="84" y={y(p) + 4} textAnchor="end" fill="#475569">
                  {fmt(p)}
                </text>
                <line x1="92" x2="476" y1={y(p)} y2={y(p)} stroke="#e2e8f0" />
              </g>
            ))}
          <polyline
            points={points.map((p) => p.x + ',' + p.y).join(' ')}
            fill="none"
            stroke="#2563eb"
            strokeWidth="2.5"
          />
          {points.map(({ x, y, r }, i) => (
            <g key={r.id}>
              <circle cx={x} cy={y} r={rows.length > 60 ? 1.5 : 4} fill="#2563eb">
                <title>
                  {dateLabel.format(new Date(r.changedAt))} · Rp{fmt(r.price)}
                </title>
              </circle>
              {(i === 0 ||
                i === rows.length - 1 ||
                ((rows.length <= 5 || i % Math.ceil((rows.length - 1) / 4) === 0) && x < 402)) && (
                <text x={x} y="149" textAnchor={i === rows.length - 1 ? 'end' : 'middle'} fill="#475569">
                  {dateLabel.format(new Date(r.changedAt))}
                </text>
              )}
            </g>
          ))}
        </svg>
      )}
      <div className="overflow-auto">
        <table>
          <thead>
            <tr>
              {['Waktu WIB', 'Lama (Rp)', 'Baru (Rp)', 'Perubahan', 'Pengguna', 'Sumber', 'Catatan'].map(
                (h) => (
                  <th key={h}>{h}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.changedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</td>
                <td>{r.previous === null ? '—' : fmt(r.previous)}</td>
                <td>{fmt(r.price)}</td>
                <td>
                  <Delta row={r} />
                </td>
                <td>{r.actor}</td>
                <td>{[r.source, r.supplier, r.purchaseId].filter(Boolean).join(' · ')}</td>
                <td>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
export default function History({
  id,
  kind,
  name,
  unit,
}: {
  id: string;
  kind: 'product' | 'rate';
  name: string;
  unit?: string;
}) {
  const [open, setOpen] = useState(false);
  const [demo, select] = useState<boolean>();
  const {
    data = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['price', kind, id],
    queryFn: () => api.costs<Change[]>('/history/' + kind + '/' + id),
    enabled: open,
  });
  const key = name.trim().toUpperCase();
  const initial = data.find((row) => row.source === 'Harga awal katalog');
  const catalogExample =
    kind === 'product' && initial
      ? {
          label: 'harga ' + name + (unit ? ' per ' + unit : ''),
          unit,
          rows: samplePrices(
            'Simulasi katalog',
            [0.92, 0.96, 0.94, 1.03, 0.98, 1].map((factor) => Math.round(initial.price * factor)),
          ),
        }
      : undefined;
  const example =
    kind === 'rate' && key === 'EMKL'
      ? emkl
      : kind === 'product' && key === 'TEPUNG TERIGU'
        ? flour
        : catalogExample;
  const showing = example && (demo ?? (!isLoading && !isError && data.length < 2));
  return (
    <>
      <button
        type="button"
        className="inline-flex cursor-pointer items-center gap-1 text-sm text-blue-700"
        onClick={() => {
          select(undefined);
          setOpen(true);
        }}
      >
        <ChartNoAxesCombined size={16} />
        Riwayat
      </button>
      {open &&
        createPortal(
          <Modal size="xl" isOpen onClose={() => setOpen(false)} title={'Riwayat harga · ' + name}>
            <div className={css.page + ' max-h-[70vh] overflow-auto'}>
              {example && (
                <div className={css.bar}>
                  {[false, true].map((d) => (
                    <button
                      type="button"
                      key={String(d)}
                      aria-pressed={showing === d}
                      className={showing === d ? css.primary : ''}
                      onClick={() => select(d)}
                    >
                      {d ? 'Contoh grafik' : 'Riwayat asli'}
                    </button>
                  ))}
                </div>
              )}
              {showing ? (
                <>
                  <div className={css.warning}>
                    Simulasi {example.label}. Angka contoh ini tidak digunakan dalam perhitungan HPP.
                  </div>
                  <Chart rows={example.rows} unit={example.unit} />
                </>
              ) : isError ? (
                'Gagal memuat riwayat.'
              ) : isLoading ? (
                'Memuat…'
              ) : data.length ? (
                <Chart rows={data} unit={unit} />
              ) : (
                <p>
                  Belum ada riwayat harga.{' '}
                  {kind === 'product'
                    ? 'Harga dicatat saat harga bahan atau kemasan diubah atau pembelian diterima.'
                    : 'Perubahan tarif akan muncul di sini.'}
                </p>
              )}
            </div>
          </Modal>,
          document.body,
        )}
    </>
  );
}
