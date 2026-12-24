'use client';

import Link from 'next/link';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Select, Modal } from '@/components/ui';
import { api } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/utils';
import { fmt, kg, sum, type ReportOrder, type Reports } from '@/lib/work-reports';
import ReportForm from './ReportForm';
import ReportSheet from './ReportSheet';
import css from './sheet.module.css';

export default function WorkReports({ packing }: { packing: boolean }) {
  const [id, setId] = useState('');
  const [index, setIndex] = useState(0);
  const list = useQuery({
    queryKey: ['report-orders'],
    queryFn: () => api.reportOrders(),
    staleTime: 0,
  });
  const detail = useQuery({
    queryKey: ['report-order', id],
    queryFn: () => api.reportOrder(id),
    enabled: !!id,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const order = detail.data;
  const error = list.error || detail.error;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Laporan {packing ? 'Packing' : 'Produksi'}</h1>
          <p className="text-sm text-gray-600">
            {packing
              ? 'Total karton memperbarui produksi aktual PO. Jumlah kirim tetap terpisah.'
              : 'Catat pekerjaan harian per produk. Penggunaan bahan tidak mengurangi stok.'}
          </p>
        </div>
        {packing && (
          <Link
            href="/dashboard/production/packaging/legacy"
            className="text-sm text-blue-700 underline"
          >
            Laporan lama tanpa PO
          </Link>
        )}
      </header>
      <Card className="grid gap-4 p-5 md:grid-cols-[1fr_2fr]">
        <Select
          label="PO Customer"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setIndex(0);
          }}
          options={[
            { value: '', label: list.isLoading ? 'Memuat…' : 'Pilih PO…' },
            ...(list.data ?? []).map((o) => ({
              value: o.id,
              label: 'PO ' + o.number + (o.finalized ? ' · Final' : ''),
            })),
          ]}
        />
        <Select
          label="Produk dalam PO"
          value={index}
          disabled={!order}
          onChange={(e) => setIndex(Number(e.target.value))}
          options={
            order
              ? order.lines.map((l, i) => ({
                  value: String(i),
                  label: [
                    i + 1 + '. ' + l.description,
                    l.code,
                    l.grams + ' g × ' + l.packs,
                    l.ordered + ' karton',
                    l.expiry,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                }))
              : [{ value: '0', label: 'Pilih PO dahulu' }]
          }
        />
      </Card>
      {error ? (
        <p role="alert">{getApiErrorMessage(error)}</p>
      ) : !list.data?.length && !list.isLoading ? (
        <p>Belum ada PO Customer. Minta Super Admin membuat PO di menu Sales.</p>
      ) : detail.isLoading ? (
        <p>Memuat laporan…</p>
      ) : (
        order?.lines[index] && (
          <LineReport key={id + '-' + index} order={order} index={index} packing={packing} />
        )
      )}
    </div>
  );
}

function LineReport({ order, index, packing }: { order: ReportOrder; index: number; packing: boolean }) {
  const client = useQueryClient();
  const line = order.lines[index];
  const production = line.reports?.production;
  const packs = line.reports?.packing ?? [];
  const rows = packing ? packs : (production?.rows ?? []);
  const [edit, setEdit] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const target = packing ? line.ordered : production?.target;
  const total = packing ? sum(packs, (r) => r.cartons) : sum(production?.rows ?? [], (r) => r.output);
  const unit = packing
    ? 'karton'
    : (production?.process ?? line.process) === 'processing'
      ? 'botol'
      : 'kg';
  const kind = packing ? 'packing' : 'production';
  const close = () => {
    if (!busy) {
      setEdit(null);
      setMessage('');
    }
  };
  async function save(reports: Reports) {
    if (busy || order.finalized) return;
    if (
      packing &&
      line.actual &&
      !line.reports?.packing &&
      !confirm(
        'Produksi aktual lama ' +
          line.actual +
          ' karton akan diganti dengan total packing ' +
          sum(reports.packing ?? [], (r) => r.cartons) +
          ' karton. Lanjutkan?',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const fields = packing ? { rows: reports.packing } : reports.production;
      const response = await api.saveReport(order.id, kind, {
        revision: order.revision,
        line: index,
        ...fields,
      });
      const updated = { ...line, reports: { ...line.reports, ...reports } };
      if (reports.packing) updated.actual = sum(reports.packing, (r) => r.cartons);
      if (reports.production?.rows.length === 0) delete updated.reports.production;
      client.setQueryData(['report-order', order.id], {
        ...order,
        revision: response.data.data.revision,
        lines: order.lines.map((l, i) => (i === index ? updated : l)),
      });
      client.invalidateQueries({ queryKey: ['customer-pos'] });
      setEdit(null);
    } catch (e) {
      setMessage(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function remove(i: number) {
    if (
      !confirm(
        'Hapus catatan tanggal ' +
          rows[i].date +
          '?' +
          (packing ? ' Produksi aktual akan dihitung ulang.' : ''),
      )
    )
      return;
    if (packing) void save({ packing: packs.filter((_, j) => j !== i) });
    else if (production)
      void save({ production: { ...production, rows: production.rows.filter((_, j) => j !== i) } });
  }
  const sheet = <ReportSheet line={line} number={order.number} packing={packing} />;
  return (
    <>
      {order.finalized && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          PO final. Buat revisi di Sales → PO Customer untuk mengubah laporan.
        </p>
      )}
      {packing && line.actual > 0 && !line.reports?.packing && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Produksi aktual lama {fmt(line.actual)} karton. Catatan pertama akan mengganti angka ini.
          Sertakan hasil sebelumnya jika masih berlaku.
        </p>
      )}
      <div className="grid grid-cols-3 gap-3">
        {['Target', 'Total hasil', 'Selisih'].map((label, i) => {
          const value = [target, total, target == null ? undefined : total - target][i];
          return (
            <Card key={label} className="p-3 sm:p-5">
              <p className="text-sm text-gray-500">{label}</p>
              <strong className="text-lg tabular-nums">
                {value == null ? '—' : fmt(value) + ' ' + unit}
              </strong>
            </Card>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{line.description}</h2>
          <span className="text-sm text-gray-600">
            {fmt(line.grams)} g × {line.packs} pack · {fmt(kg(line))} kg per karton
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!rows.length || busy} onClick={() => window.print()}>
            Cetak / Simpan PDF
          </Button>
          {!order.finalized && (
            <Button
              disabled={busy}
              onClick={() => {
                setMessage('');
                setEdit(rows.length);
              }}
            >
              + Tambah laporan
            </Button>
          )}
        </div>
      </div>
      {message && edit === null && (
        <p role="alert" className="text-red-700">
          {message}
        </p>
      )}
      <Card className="overflow-x-auto p-4">
        {rows.length ? (
          <ReportSheet
            line={line}
            number={order.number}
            packing={packing}
            actions={
              order.finalized
                ? undefined
                : (i) => (
                    <div className="flex gap-2">
                      <button
                        disabled={busy}
                        className="text-blue-700"
                        onClick={() => {
                          setMessage('');
                          setEdit(i);
                        }}
                      >
                        Ubah
                      </button>
                      <button disabled={busy} className="text-red-700" onClick={() => remove(i)}>
                        Hapus
                      </button>
                    </div>
                  )
            }
          />
        ) : (
          <p className="py-8 text-center text-gray-500">
            Belum ada laporan {packing ? 'packing' : 'produksi'} untuk baris PO ini.
          </p>
        )}
      </Card>
      {packing && (
        <p className="text-xs text-gray-600">
          Persentase remukan dihitung dari berat remukan dibagi berat hasil packing × 100%.
        </p>
      )}
      {edit !== null && (
        <Modal
          isOpen
          size="xl"
          title={(edit === rows.length ? 'Tambah' : 'Ubah') + ' laporan · ' + line.description}
          onClose={close}
        >
          <ReportForm {...{ line, packing, edit, save, close, busy, message }} />
        </Modal>
      )}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className={css.print}>
            <style>{'@media print { @page { size: A4 landscape; margin: 10mm; } }'}</style>
            {sheet}
          </div>,
          document.body,
        )}
    </>
  );
}
