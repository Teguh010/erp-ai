'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Badge } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatCurrency, formatDate, getApiErrorMessage } from '@/lib/utils';
import { docs, totals, type Doc, type Order } from '@/lib/customer-po';
import ProductionProgress from './ProductionProgress';
import { Editor } from './Editor';
import { SalesCodeOption } from '../invoices/ProformaTable';
import { Documents } from './Documents';
import css from './po.module.css';

function blank(): Order {
  return {
    number: '',
    invoiceNo: '',
    customerId: '',
    revision: 0,
    finalized: false,
    payload: {
      date: new Date().toLocaleDateString('sv-SE'),
      issuer: { name: '', logo: '' },
      shipment: {},
      lines: [],
    },
  };
}

export default function CustomerOrders() {
  const { user, _hasHydrated } = useAuthStore();
  if (!_hasHydrated) return null;
  if (user?.role !== 'SUPER_ADMIN') return <p>Hanya Super Admin yang dapat mengakses dokumen PO.</p>;
  return <Workspace />;
}

function Workspace() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['customer-pos'], queryFn: () => api.customerPOs() });
  const [order, setOrder] = useState<Order | null>(null);
  const [draft, edit] = useState<Order | null>(null);
  const [archived, showArchive] = useState<Order | null>(null);
  const [salesCodeChoice, setSalesCodeChoice] = useState<boolean>();
  const [tab, select] = useState<Doc>('Invoice Real');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [query, search] = useState('');
  const shown = archived ?? order;
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function opened(o: Order | null) {
    if (o?.id !== order?.id) setSalesCodeChoice(undefined);
    setOrder(o);
    edit(null);
    showArchive(null);
    window.scrollTo(0, 0);
  }
  async function change(action: 'revise' | 'finalize') {
    if (
      !order ||
      !confirm(
        action === 'finalize'
          ? 'Finalisasi kelima dokumen dan simpan versi ini?'
          : 'Buat draft revisi? Versi final sebelumnya tetap tersedia.',
      )
    )
      return;
    await run(async () => {
      const updated = await api.changePO(order, action);
      opened({
        ...updated,
        archives: updated.archives ?? [
          { revision: updated.revision, finalizedAt: new Date().toISOString() },
          ...(order.archives ?? []),
        ],
      });
      if (action === 'revise') edit(updated);
      void client.invalidateQueries({ queryKey: ['customer-pos'] });
    });
  }
  const alert = error && (
    <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
      {error}
    </div>
  );
  if (draft)
    return (
      <form
        className={css.workspace}
        onSubmit={(e) => {
          e.preventDefault();
          if (uploading || busy) return;
          if (!draft.payload.lines.length) {
            setError('Tambahkan minimal satu produk.');
            return;
          }
          void run(async () => {
            const saved = await api.savePO(draft);
            opened({ ...saved, archives: draft.archives });
            void client.invalidateQueries({ queryKey: ['customer-pos'] });
          });
        }}
      >
        <h1>{draft.id ? 'Edit PO ' + draft.number : 'Buat PO Customer'}</h1>
        <fieldset disabled={busy} className="grid min-w-0 gap-5">
          <Editor order={draft} change={edit} setBusy={setUploading} />
        </fieldset>
        <div className={css.actions}>
          {alert}
          <Button
            type="button"
            variant="outline"
            disabled={busy || uploading}
            onClick={() => {
              edit(null);
              setError('');
            }}
          >
            Batal
          </Button>
          <Button type="submit" disabled={busy || uploading}>
            Simpan draft
          </Button>
        </div>
      </form>
    );
  if (!shown || !order)
    return (
      <div className={css.workspace}>
        <div className={css.bar}>
          <div>
            <h1>PO Customer</h1>
            <p>Pesanan, hasil produksi dan dokumen ekspor</p>
          </div>
          <Button
            disabled={busy}
            onClick={() => {
              edit(blank());
              setError('');
            }}
          >
            + Buat PO Customer
          </Button>
        </div>
        {alert}
        <section className={css.block}>
          <input
            aria-label="Cari PO"
            placeholder="Cari PO, invoice atau pelanggan"
            className="rounded-lg border border-gray-200 px-3 py-2 w-full max-w-md"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {list.error ? (
            <p>{getApiErrorMessage(list.error)}</p>
          ) : list.isLoading ? (
            <p>Memuat pesanan…</p>
          ) : !list.data?.length ? (
            <p>Belum ada PO Customer.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className={css.list}>
                <thead>
                  <tr>
                    {[
                      'Nomor PO',
                      'Pelanggan',
                      'Tanggal',
                      'Pesanan',
                      'Produksi',
                      'Kirim',
                      'Status',
                      '',
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.data
                    .filter((o) =>
                      [o.number, o.invoiceNo, o.customerName]
                        .join(' ')
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    )
                    .map((o) => (
                      <tr key={o.id}>
                        <td>
                          <b>PO {o.number}</b>
                          <p>{o.invoiceNo}</p>
                        </td>
                        <td>{o.customerName}</td>
                        <td>{formatDate(o.date)}</td>
                        <td>{o.ordered}</td>
                        <td>{o.actual}</td>
                        <td>{o.shipped}</td>
                        <td>
                          <Badge variant={o.finalized ? 'success' : 'warning'}>
                            {o.finalized ? 'Final' : 'Draft'}
                          </Badge>
                        </td>
                        <td>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                select('Invoice Real');
                                opened(await api.customerPO(o.id!));
                              })
                            }
                          >
                            Detail
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  const { lines, issuer, customerName } = shown.payload;
  const t = totals(lines);
  const missing = lines.filter((l) => l.shipped && (!l.expiry || !l.carton.grossKg));
  const showSalesCode = salesCodeChoice ?? lines.some((l) => l.shipped > 0 && !!l.carton.code?.trim());
  const content = <Documents order={shown} doc={tab} showSalesCode={showSalesCode} />;
  return (
    <div className={css.workspace}>
      <div className={css.bar}>
        <button
          className="text-sm text-blue-700"
          onClick={() => {
            opened(null);
            setError('');
          }}
        >
          ← Semua PO
        </button>
        {!!order.archives?.length && (
          <select
            aria-label="Riwayat versi"
            className="rounded-lg border p-2 text-sm"
            disabled={busy}
            value={archived?.revision ?? ''}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!v) showArchive(null);
              else void run(async () => showArchive(await api.customerPO(order.id!, v)));
            }}
          >
            <option value="">Versi aktif</option>
            {order.archives.map((a) => (
              <option key={a.revision} value={a.revision}>
                Arsip final v{a.revision} · {formatDate(a.finalizedAt)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className={css.bar}>
        <div>
          <h1>
            PO {shown.number}{' '}
            <Badge variant={shown.finalized ? 'success' : 'warning'}>
              {archived ? 'Arsip' : shown.finalized ? 'Final' : 'Draft'} v{shown.revision}
            </Badge>
          </h1>
          <p>
            {customerName} · {issuer.name}
          </p>
        </div>
        {!archived &&
          (shown.finalized ? (
            <Button disabled={busy} onClick={() => change('revise')}>
              Buat revisi
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => {
                  edit(shown);
                  setError('');
                }}
              >
                Edit PO
              </Button>
              <Button
                disabled={busy || !!missing.length || !t.shipped}
                onClick={() => change('finalize')}
              >
                Finalisasi
              </Button>
            </div>
          ))}
      </div>
      {alert}
      <section className={css.block}>
        <div className={css.stats}>
          {[
            ['Pesanan', t.ordered],
            ['Produksi', t.actual],
            ['Selisih', t.actual - t.ordered],
            ['Kirim', t.shipped],
            ['Total pengiriman', formatCurrency(t.amount)],
          ].map(([label, value]) => (
            <div key={label}>
              <p>{label}</p>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <ProductionProgress lines={lines} />
        {(!t.shipped || !!missing.length) && (
          <p className="text-amber-800">
            {!t.shipped
              ? 'Belum ada karton yang dikirim.'
              : `Lengkapi ${[
                  missing.some((l) => !l.carton.grossKg) && 'berat kemasan atau hasil timbang',
                  missing.some((l) => !l.expiry) && 'best before',
                ].filter(Boolean).join(' dan ')} pada ${missing.length} baris melalui Edit PO sebelum finalisasi.`}
          </p>
        )}
        {lines.some((l) => l.shipped > l.actual) && (
          <p className="text-amber-800">
            Jumlah kirim melebihi produksi aktual pada sebagian produk. Periksa ketersediaan sebelum
            pengiriman.
          </p>
        )}
      </section>
      <div className={css.bar}>
        <nav className="flex flex-wrap gap-1">
          {docs.map((d) => (
            <button
              key={d}
              aria-pressed={tab === d}
              onClick={() => select(d)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-gray-600 aria-pressed:bg-blue-100 aria-pressed:text-blue-800"
            >
              {d}
            </button>
          ))}
        </nav>
        {tab === 'Invoice Real' && (
          <SalesCodeOption checked={showSalesCode} onChange={setSalesCodeChoice} />
        )}
        <Button disabled={busy} onClick={() => window.print()}>
          Cetak / Simpan PDF
        </Button>
      </div>
      <div className={css.preview}>{content}</div>
      {createPortal(
        <div className={css.print}>
          <style>
            {'@media print { @page { size: A4 ' +
              (tab === 'Produksi' ? 'landscape' : 'portrait') +
              '; margin:0 } }'}
          </style>
          {content}
        </div>,
        document.body,
      )}
    </div>
  );
}
