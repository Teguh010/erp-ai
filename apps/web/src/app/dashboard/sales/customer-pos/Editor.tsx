import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { readLogo } from '@/lib/read-logo';
import { formatCurrency, getApiErrorMessage } from '@/lib/utils';
import { automaticGross, dimensions, withPackaging, type Carton } from '@/lib/cartons';
import {
  cartonPrice,
  net,
  totals,
  type Company,
  type Order,
  type Line,
  type Customer,
  type Product,
} from '@/lib/customer-po';
import css from './po.module.css';

function CompanyEditor({
  issuer,
  change,
  setBusy,
}: {
  issuer: Company;
  change: (p: Company) => void;
  setBusy: (busy: boolean) => void;
}) {
  const client = useQueryClient();
  const profiles = useQuery({ queryKey: ['exportCompanies'], queryFn: () => api.exportProfiles() });
  const [selected, select] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  async function perform(fn: () => Promise<void>) {
    setLoading(true);
    setBusy(true);
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error && !('response' in e) ? e.message : getApiErrorMessage(e));
    } finally {
      setLoading(false);
      setBusy(false);
    }
  }
  const choose = (id: string) => {
    select(id);
    setMessage('');
    change(profiles.data?.find((p) => p.id === id)?.profile ?? { name: '', logo: '' });
  };
  return (
    <fieldset className={css.block} disabled={loading}>
      <h2>Perusahaan penerbit</h2>
      <div className={css.grid}>
        <Select
          label="Profil PT"
          value={selected}
          options={[
            { value: '', label: 'Salinan PO / PT baru' },
            ...(profiles.data ?? []).map((p) => ({ value: p.id, label: p.name })),
          ]}
          onChange={(e) => choose(e.target.value)}
        />
        {(
          [
            ['name', 'Nama PT'],
            ['address', 'Alamat PT'],
            ['signer', 'Penanggung jawab'],
            ['bank', 'Bank'],
            ['account', 'Nomor rekening'],
            ['holder', 'Pemilik rekening'],
          ] as const
        ).map(([k, label]) => (
          <Input
            key={k}
            label={label}
            required={k === 'name'}
            maxLength={k === 'address' ? 400 : k === 'name' ? 160 : 120}
            value={issuer[k] ?? ''}
            onChange={(e) => change({ ...issuer, [k]: e.target.value })}
          />
        ))}
      </div>
      <div className={css.grid}>
        {(
          [
            ['logo', 'Logo'],
            ['signature', 'Tanda tangan'],
            ['stamp', 'Stempel'],
          ] as const
        ).map(([field, label]) => (
          <div key={field}>
            <Input
              label={label}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file)
                  void perform(async () => {
                    const data = await readLogo(file);
                    change({ ...issuer, [field]: data });
                  });
              }}
            />
            {issuer[field] && (
              <div className="mt-2 flex gap-3">
                <img className="h-12 max-w-32 object-contain" src={issuer[field]} alt={label} />
                <Button variant="ghost" type="button" onClick={() => change({ ...issuer, [field]: '' })}>
                  Hapus
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap items-center">
        <Button
          type="button"
          variant="outline"
          disabled={!issuer.name.trim() || loading}
          onClick={() =>
            void perform(async () => {
              if (selected && !confirm('Perbarui profil PT untuk PO berikutnya?')) return;
              const saved = await api.saveProfile(issuer, selected);
              await client.invalidateQueries({ queryKey: ['exportCompanies'] });
              select(saved.id);
              setMessage('Profil PT tersimpan di database.');
            })
          }
        >
          {selected ? 'Perbarui profil PT' : 'Simpan profil PT'}
        </Button>
        <span className="text-sm">
          {loading ? 'Memproses…' : profiles.error ? getApiErrorMessage(profiles.error) : message}
        </span>
      </div>
      <p>
        Gambar PNG, JPG atau WebP hingga 2 MB. Simpan profil agar dapat dipilih dari perangkat lain.
        Perubahan profil tidak mengubah PO lama.
      </p>
    </fieldset>
  );
}

function measuredWeight(line: Line) {
  // Older POs stored the manual weight directly on the carton.
  return line.measuredGrossKg ?? (line.carton.packagingKg == null ? line.carton.grossKg : undefined);
}

function Lines({ lines, change }: { lines: Line[]; change: (rows: Line[]) => void }) {
  const [pid, setPid] = useState('');
  const [variant, setVariant] = useState(0);
  const products = useQuery({
    queryKey: ['products', 'finished-invoice'],
    queryFn: () => api.getProducts({ finishedGoodsOnly: true, limit: 500 }),
  });
  const catalog: Product[] = Array.isArray(products.data?.data)
    ? products.data.data
    : (products.data?.data?.data ?? []);
  const product = catalog.find((p) => p.id === pid);
  const cartons = product?.cartons ?? [];
  const [qty, setQty] = useState('1');
  const [error, setError] = useState('');
  const edit = (idx: number, patch: Partial<Line>) =>
    change(lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const pack = (idx: number, patch: Partial<Carton>) =>
    edit(idx, { carton: { ...lines[idx].carton, ...patch } });
  function weigh(idx: number, packagingKg?: number, measuredGrossKg?: number) {
    const carton = { ...lines[idx].carton, packagingKg };
    carton.grossKg = measuredGrossKg ?? automaticGross(carton);
    edit(idx, { carton, measuredGrossKg });
  }
  const t = totals(lines);
  return (
    <section className={css.block}>
      <h2>Produk & realisasi</h2>
      <p>
        Jumlah kirim awal mengikuti pesanan. Produksi aktual mengikuti Laporan Packing. Jumlah kirim bisa diubah terpisah.
        Berat kemasan diambil dari master saat produk ditambahkan. Jika kosong, isi di sini.
        Kosongkan hasil timbang untuk kembali ke hitungan otomatis. Isi best before sebelum finalisasi.
      </p>
      {lines.map((line, i) => (
        <div className={css.item} key={i}>
          <div className={css.bar}>
            <b>
              {i + 1}. {line.description} · {line.carton.code} {line.carton.grams} g ×{' '}
              {line.carton.packs} · {dimensions(line.carton)} cm
            </b>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!!line.reports?.packing?.length || !!line.reports?.production?.rows.length}
              title="Hapus laporan terkait sebelum menghapus baris"
              onClick={() => change(lines.filter((_, j) => j !== i))}
            >
              Hapus
            </Button>
          </div>
          <div className={css.fields}>
            {(
              [
                ['ordered', 'Pesanan'],
                ['actual', 'Produksi aktual'],
                ['shipped', 'Jumlah kirim'],
              ] as const
            ).map(([k, label]) => (
              <Input
                key={k}
                label={label}
                type="number"
                readOnly={k === 'actual'}
                className={k === 'actual' ? 'bg-gray-100' : ''}
                min={k === 'ordered' ? 1 : 0}
                max={10000000}
                required
                value={Number.isFinite(line[k]) ? line[k] : ''}
                onChange={(e) => edit(i, { [k]: e.target.valueAsNumber })}
              />
            ))}
            <Input
              label="Rp / pack"
              type="number"
              min={0}
              required
              value={Number.isFinite(line.carton.price) ? line.carton.price : ''}
              onChange={(e) => pack(i, { price: e.target.valueAsNumber })}
            />
            <Input
              label="Kemasan / karton (kg)"
              type="number"
              step="any"
              min={0}
              max={1000000}
              value={line.carton.packagingKg ?? ''}
              onChange={(e) => weigh(i, e.target.value ? e.target.valueAsNumber : undefined, measuredWeight(line))}
            />
            <Input
              label="Hasil timbang / karton (kg)"
              placeholder="Opsional"
              type="number"
              step="any"
              min={net(line)}
              value={measuredWeight(line) ?? ''}
              onChange={(e) => weigh(i, line.carton.packagingKg, e.target.value ? e.target.valueAsNumber : undefined)}
            />
            <Input
              label="Best before"
              type="date"
              value={line.expiry ?? ''}
              onChange={(e) => edit(i, { expiry: e.target.value || undefined })}
            />
          </div>
          <p>
            {formatCurrency(cartonPrice(line))} / karton · Netto {net(line).toLocaleString('id-ID')} kg ·
            {line.carton.grossKg != null && (
              <strong>
                Gross {line.carton.grossKg.toLocaleString('id-ID', { maximumFractionDigits: 9 })} kg/karton
                {line.measuredGrossKg == null && line.carton.packagingKg != null ? ' (otomatis)' : ' (timbang)'}
                {Number.isFinite(line.shipped) && ` · Total kirim ${(line.carton.grossKg * line.shipped).toLocaleString('id-ID')} kg`} ·{' '}
              </strong>
            )}
            Selisih produksi {line.actual - line.ordered}
            {line.shipped > line.actual && (
              <span className="text-amber-800"> · Kirim melebihi produksi aktual</span>
            )}
          </p>
        </div>
      ))}
      <div className={css.grid}>
        <Select
          label="Produk"
          value={pid}
          options={[
            { value: '', label: 'Pilih produk…' },
            ...catalog.map((p) => ({ value: p.id, label: p.name })),
          ]}
          onChange={(e) => {
            setPid(e.target.value);
            setVariant(0);
            setError('');
          }}
        />
        <Select
          label="Kemasan"
          value={variant}
          options={cartons.map((c, i) => ({
            value: String(i),
            label: [c.code, c.grams + ' g × ' + c.packs, dimensions(c) + ' cm', formatCurrency(c.price)]
              .filter(Boolean)
              .join(' · '),
          }))}
          onChange={(e) => setVariant(Number(e.target.value))}
        />
        <Input
          label="Pesanan (karton)"
          type="number"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
        <div className="self-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const ordered = Number(qty);
              if (!product || !cartons[variant] || !Number.isInteger(ordered) || ordered < 1) {
                setError('Pilih produk, kemasan dan jumlah karton positif.');
                return;
              }
              change([
                ...lines,
                {
                  productId: product.id,
                  description: product.name,
                  carton: withPackaging(cartons[variant]),
                  ordered,
                  shipped: ordered,
                  actual: 0,
                },
              ]);
              setPid('');
              setQty('1');
              setVariant(0);
              setError('');
            }}
          >
            + Tambah produk
          </Button>
        </div>
      </div>
      {product && !cartons.length && <p>Tambahkan kemasan dahulu di Inventory → Produk.</p>}
      {(error || products.error) && (
        <p role="alert">{products.error ? getApiErrorMessage(products.error) : error}</p>
      )}
      <strong>
        {t.shipped} karton dikirim · {formatCurrency(t.amount)}
      </strong>
    </section>
  );
}

export function Editor({
  order,
  change,
  setBusy,
}: {
  order: Order;
  change: (o: Order) => void;
  setBusy: (busy: boolean) => void;
}) {
  const query = useQuery({ queryKey: ['customers'], queryFn: () => api.getCustomers() });
  const customers: Customer[] = query.data?.data ?? [];
  const data = order.payload;
  const set = (patch: Partial<typeof data>) => change({ ...order, payload: { ...data, ...patch } });
  return (
    <>
      <section className={css.block}>
        <h2>Pesanan pelanggan</h2>
        <div className={css.grid}>
          <Input
            label="Nomor PO"
            required
            maxLength={80}
            value={order.number}
            onChange={(e) => change({ ...order, number: e.target.value })}
          />
          <Select
            label="Customer"
            required
            value={order.customerId}
            error={query.error ? getApiErrorMessage(query.error) : undefined}
            options={[
              { value: '', label: 'Pilih customer…' },
              ...customers.map((c) => ({ value: c.id, label: c.name })),
            ]}
            onChange={(e) => {
              const c = customers.find((v) => v.id === e.target.value);
              change({
                ...order,
                customerId: e.target.value,
                payload: {
                  ...data,
                  customerName: c?.name,
                  shipment: {
                    ...data.shipment,
                    consignee: c?.name,
                    phone: c?.phone ?? '',
                    address: '',
                    attention: '',
                    notify: '',
                  },
                },
              });
            }}
          />
          <Input
            label="Nomor invoice"
            required
            maxLength={120}
            value={order.invoiceNo}
            onChange={(e) => change({ ...order, invoiceNo: e.target.value })}
          />
          <Input
            label="Tanggal invoice"
            type="date"
            required
            value={data.date}
            onChange={(e) => set({ date: e.target.value })}
          />
        </div>
      </section>
      <CompanyEditor issuer={data.issuer} change={(issuer) => set({ issuer })} setBusy={setBusy} />
      <section className={css.block}>
        <h2>Pengiriman</h2>
        <div className={css.grid}>
          {(
            [
              ['consignee', 'Consignee'],
              ['address', 'Alamat penerima'],
              ['phone', 'Telepon'],
              ['attention', 'Attn'],
              ['notify', 'Notify party'],
              ['date', 'Tanggal pengiriman'],
              ['loading', 'Port of loading'],
              ['port', 'Destination port'],
              ['destination', 'Final destination'],
              ['container', 'Container'],
            ] as const
          ).map(([k, label]) => (
            <Input
              key={k}
              label={label}
              type={k === 'date' ? 'date' : 'text'}
              value={data.shipment[k] ?? ''}
              onChange={(e) => set({ shipment: { ...data.shipment, [k]: e.target.value || undefined } })}
            />
          ))}
        </div>
        <label>
          Remark
          <textarea
            maxLength={3000}
            className="w-full rounded-lg border border-gray-300 p-2"
            value={data.notes ?? ''}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </label>
      </section>
      <Lines lines={data.lines} change={(lines) => set({ lines })} />
    </>
  );
}
