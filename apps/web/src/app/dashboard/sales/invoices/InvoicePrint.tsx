import type { Issuer, Shipment, Carton } from '@/lib/cartons';
import { ProformaTable } from './ProformaTable';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Input, Select } from '@/components/ui';
import { formatCurrency, formatDate } from '@/lib/utils';
import styles from './invoice-print.module.css';

export interface PrintableInvoice {
  proforma?: boolean;
  issuer?: Issuer;
  shipment?: Shipment;
  number: string;
  date: string;
  status: string;
  customer: { name: string; address?: string };
  notes?: string;
  totalAmount: number;
  items: {
    id: string;
    description?: string;
    carton?: Carton;
    product: { name: string };
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }[];
}

const blank = { name: '', logo: '' };

function loadProfiles(key: string): Issuer[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(data)
      ? data.filter(
          (p) =>
            typeof p?.name === 'string' &&
            typeof p.logo === 'string' &&
            (!p.logo || p.logo.startsWith('data:image/png;base64,')),
        )
      : [];
  } catch {
    return [];
  }
}

async function readLogo(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
    throw new Error('Gunakan PNG, JPG atau WebP hingga 2 MB.');
  }
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 600 / image.width, 300 / image.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error();
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    image.close();
  }
}

export default function InvoicePrint({
  invoice,
  userId,
  close,
  submit,
  saving,
  error,
}: {
  submit?: (profile: Issuer) => void;
  saving?: boolean;
  error?: string;
  invoice: PrintableInvoice;
  userId: string;
  close: () => void;
}) {
  const key = 'invoice-profiles:' + userId;
  const [profiles, setProfiles] = useState(() => loadProfiles(key));
  const [selected, setSelected] = useState('');
  const [issuer, setIssuer] = useState<Issuer>(invoice.issuer ?? blank);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [readyLogo, setReadyLogo] = useState('');
  const name = issuer.name.trim();
  const ready = !!name && !busy && (!issuer.logo || readyLogo === issuer.logo);

  function choose(value: string) {
    setSelected(value);
    setIssuer(profiles.find((p) => p.name === value) ?? blank);
    setMessage('');
  }

  function save(remove = false) {
    const updated = profiles.filter((p) => p.name !== selected);
    if (!remove) {
      if (updated.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        setMessage('Nama PT sudah ada. Pilih profil tersebut untuk mengubahnya.');
        return;
      }
      updated.push({ ...issuer, name, address: issuer.address?.trim() });
    }
    try {
      localStorage.setItem(key, JSON.stringify(updated));
      setProfiles(updated);
      setSelected(remove ? '' : name);
      if (remove) setIssuer(blank);
      setMessage(remove ? 'Profil dihapus dari browser.' : 'Profil tersimpan di browser ini.');
    } catch {
      setMessage('Profil gagal disimpan. Periksa ruang penyimpanan browser.');
    }
  }

  async function upload(file: File) {
    setBusy(true);
    setMessage('');
    try {
      const logo = await readLogo(file);
      setIssuer((prev) => ({ ...prev, logo }));
    } catch (error) {
      setMessage(
        error instanceof Error && error.message.startsWith('Gunakan')
          ? error.message
          : 'Logo gagal dibaca. Pilih gambar lain.',
      );
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cetak invoice"
      className={styles.overlay}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
      {/* Keep the page rule scoped to the open print dialog. */}
      <style>{'@media print { @page { size: A4; margin: 0; } }'}</style>
      <div className={styles.panel}>
        <div className={styles.controls}>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Penerbit invoice</h2>
            <Button variant="ghost" onClick={close}>
              Tutup
            </Button>
          </div>
          <Select
            id="issuer"
            label="Profil PT"
            value={selected}
            disabled={busy}
            onChange={(e) => choose(e.target.value)}
            options={[
              { value: '', label: 'PT baru / isi manual' },
              ...profiles.map((p) => ({ value: p.name, label: p.name })),
            ]}
          />
          <Input
            id="issuer-name"
            autoFocus
            label="Nama PT"
            placeholder="Nama lengkap perusahaan"
            value={issuer.name}
            maxLength={160}
            onChange={(e) => {
              setIssuer({ ...issuer, name: e.target.value });
              setMessage('');
            }}
          />
          <label className="text-sm font-medium">
            Alamat PT (opsional)
            <textarea
              rows={3}
              maxLength={400}
              value={issuer.address ?? ''}
              className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2 font-normal"
              onChange={(e) => {
                setIssuer({ ...issuer, address: e.target.value });
                setMessage('');
              }}
            />
          </label>
          <Input
            id="issuer-logo"
            label="Logo (opsional, maksimal 2 MB)"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
          {issuer.logo && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setIssuer({ ...issuer, logo: '' })}
            >
              Hapus logo
            </Button>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Rekening &amp; penanggung jawab
            </summary>
            {(
              [
                ['bank', 'Nama bank'],
                ['account', 'Nomor rekening'],
                ['holder', 'Pemilik rekening'],
                ['signer', 'Penanggung jawab'],
              ] as const
            ).map(([field, label]) => (
              <Input
                key={field}
                label={label}
                maxLength={120}
                value={issuer[field] ?? ''}
                onChange={(e) => setIssuer({ ...issuer, [field]: e.target.value })}
              />
            ))}
          </details>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!ready} onClick={() => save()}>
              {selected ? 'Perbarui profil' : 'Simpan profil'}
            </Button>
            {selected && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (confirm('Hapus profil ' + selected + ' dari browser ini?')) save(true);
                }}
              >
                Hapus profil
              </Button>
            )}
          </div>
          <p className="text-sm text-gray-600">
            Profil disimpan hanya di browser ini untuk akun Anda.
            {submit
              ? 'Data PT di pratinjau akan disalin ke invoice saat disimpan.'
              : 'Perubahan di sini hanya berlaku untuk cetakan ini.'}
          </p>
          <p role="status" className="text-sm">
            {busy ? 'Memuat logo…' : message}
          </p>
          {error && (
            <p className="text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          {submit ? (
            <Button disabled={!ready} isLoading={saving} onClick={() => submit({ ...issuer, name })}>
              Simpan invoice
            </Button>
          ) : (
            <Button disabled={!ready} onClick={() => window.print()}>
              Cetak / Simpan PDF
            </Button>
          )}
        </div>
        <article className={styles.paper}>
          <header>
            {issuer.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={issuer.logo}
                alt="Logo PT"
                onLoad={() => setReadyLogo(issuer.logo)}
                onError={() => {
                  setReadyLogo('');
                  setMessage('Logo gagal dimuat. Ganti atau hapus logo.');
                }}
              />
            )}
            <div className="ml-auto text-right">
              <strong>{name || 'Nama PT'}</strong>
              {issuer.address && <div className="whitespace-pre-line">{issuer.address}</div>}
            </div>
          </header>
          <h1>{invoice.proforma ? 'PROFORMA INVOICE' : 'INVOICE'}</h1>
          {invoice.proforma ? (
            <ProformaTable invoice={invoice} />
          ) : (
            <>
              <div className="flex flex-wrap justify-between gap-4 my-6">
                <div>
                  Ditagihkan kepada
                  <br />
                  <b>{invoice.customer.name}</b>
                  <br />
                  {invoice.customer.address}
                </div>
                <div>
                  {invoice.number}
                  <br />
                  {formatDate(invoice.date)} · {invoice.status}
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Produk</th>
                    <th>Qty</th>
                    <th>Harga satuan</th>
                    <th>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((line) => (
                    <tr key={line.id}>
                      <td>{line.description || line.product.name}</td>
                      <td>{line.quantity}</td>
                      <td>{formatCurrency(line.unitPrice)}</td>
                      <td>{formatCurrency(line.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-right font-bold text-xl mt-5">
                Total　{formatCurrency(invoice.totalAmount)}
              </p>
            </>
          )}
          <div className={styles.terms}>
            <div>
              {invoice.notes && (
                <>
                  <b>Remark</b>
                  <br />
                  {invoice.notes}
                </>
              )}
            </div>
            {(issuer.bank || issuer.account || issuer.holder) && (
              <div className={styles.bank}>
                <b>Bank Account (IDR)</b>
                <br />
                Account Name · {issuer.holder}
                <br />
                Account No. · {issuer.account}
                <br />
                Bank Name · {issuer.bank}
              </div>
            )}
          </div>
          {issuer.signer && (
            <div className={styles.signature}>
              {name}
              <div className="mt-12">{issuer.signer}</div>
            </div>
          )}
        </article>
      </div>
    </div>,
    document.body,
  );
}
