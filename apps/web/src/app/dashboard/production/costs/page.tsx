'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/utils';
import {
  fmt,
  excel,
  recap,
  detail,
  sum,
  type Component,
  type Snapshot,
  type Version,
  type Item,
  type Order,
  type Master,
} from '@/lib/costs';
import css from './style.module.css';

function Grid({ rows }: { rows: (string | number)[][] }) {
  return (
    <table className={css.totals}>
      <thead>
        <tr>
          {rows[0].map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.slice(1).map((r, n) => (
          <tr key={n}>
            {r.map((x, j) => (
              <td key={j}>{typeof x === 'number' ? fmt(x) : x}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
type Result = { versions: Version[]; preview: Snapshot; poRevision: number };
const status = (v?: Version) => (!v ? 'Belum dibuat' : v.finalized ? 'Final' : 'Draft');
export default function Page() {
  const { data, isError, refetch } = useQuery({
    queryKey: ['costOrders'],
    queryFn: () => api.costs<Order[]>(),
  });
  const { data: master } = useQuery({
    queryKey: ['costMaster'],
    queryFn: () => api.costs<Master>('/master'),
  });
  const [q, query] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState(''),
    [filter, select] = useState('');
  const [id, open] = useState(''),
    [result, load] = useState<Result>(),
    [version, choose] = useState(0),
    [index, pick] = useState(0);
  const [draft, set] = useState<Snapshot>(),
    [dirty, mark] = useState(false),
    [busy, wait] = useState(false);
  const list = data?.filter(
    (o) =>
      (!filter || filter === status(o.latest)) &&
      o.date >= from &&
      (!to || o.date <= to) &&
      [o.number, o.customerName, ...o.products].join(' ').toLowerCase().includes(q.toLowerCase()),
  );
  async function run(task: () => Promise<void>) {
    wait(true);
    try {
      await task();
    } catch (e) {
      alert(getApiErrorMessage(e));
    } finally {
      wait(false);
    }
  }
  function show(key: string, r: Result, n = 0) {
    open(key);
    load(r);
    choose(n);
    set(r.versions[n]?.snapshot ?? r.preview);
    mark(false);
    pick(0);
  }
  function leave() {
    return !dirty || confirm('Tinggalkan perubahan yang belum disimpan?');
  }
  if (!draft || !result)
    return (
      <main className={css.page} inert={busy}>
        <div>
          <h1>HPP per PO</h1>
          <p>Pilih PO Customer untuk memeriksa biaya produksi, invoice dan margin.</p>
        </div>
        <div className={css.card}>
          <div className={css.bar}>
            <label>
              Cari
              <input
                placeholder="PO, customer, produk"
                value={q}
                onChange={(e) => query(e.target.value)}
              />
            </label>
            <label>
              Dari
              <input type="date" value={from} onChange={(e) => start(e.target.value)} />
            </label>
            <label>
              Sampai
              <input type="date" value={to} onChange={(e) => end(e.target.value)} />
            </label>
            <label>
              Status
              <select value={filter} onChange={(e) => select(e.target.value)}>
                <option value="">Semua</option>
                {['Belum dibuat', 'Draft', 'Final'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="overflow-auto">
            <table>
              <thead>
                <tr>
                  {['PO', 'Tanggal', 'Customer', 'Produk', 'Status', ''].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list?.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <b>{o.number}</b>
                    </td>
                    <td>{o.date}</td>
                    <td>{o.customerName}</td>
                    <td>{o.products.length}</td>
                    <td>{status(o.latest)}</td>
                    <td>
                      <button
                        disabled={busy}
                        onClick={() => run(async () => show(o.id, await api.costs<Result>('/' + o.id)))}
                      >
                        {o.latest ? 'Detail' : 'Buat HPP'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!list?.length &&
            (isError ? 'Gagal memuat PO.' : data ? 'Tidak ada PO yang cocok.' : 'Memuat…')}
        </div>
      </main>
    );
  const s = draft,
    v = result.versions[version],
    locked = !!v?.finalized,
    ver = v?.version ?? 1,
    stage = locked ? 'Final' : 'Draft';
  const item = s.items[index],
    total = sum([item]),
    stale = result.poRevision !== s.poRevision;
  const options = [...(master?.materials ?? []), ...(master?.rates.filter((r) => r.active) ?? [])];
  function change(items: Item[]) {
    mark(true);
    set({ ...s, items });
  }
  function edit(p: Partial<Item>) {
    change(s.items.map((x, j) => (index === j ? { ...x, ...p } : x)));
  }
  function update(n: number, p: Partial<Component>) {
    edit({ costs: item.costs.map((c, j) => (j === n ? { ...c, source: 'Manual', ...p } : c)) });
  }
  function chooseCost(value: string, row?: number) {
    const m = options[Number(value)];
    const date = (row === undefined ? '' : item.costs[row].date) || s.date;
    run(async () => {
      const value = m
        ? await api.costs<Pick<Component, 'source' | 'price'>>(
            '/price/' + ('category' in m ? 'product' : 'rate') + '/' + m.id + '/' + date,
          )
        : { price: 0, source: 'Manual' };
      const fields = { name: m?.name ?? '', unit: m?.unit ?? 'kg', date, ...value };
      if (row !== undefined) update(row, fields);
      else edit({ costs: [...item.costs, { ...fields, qty: 1 }] });
    });
  }
  function save(action: string) {
    if (
      action === 'final' &&
      !confirm(
        'Kunci HPP versi ini? Periksa kembali bahan, kemasan, tenaga dan EMKL untuk setiap produk.',
      )
    )
      return;
    run(async () => {
      const next = await api.costs<Version>('/' + id, {
        version: ver,
        revision: v?.revision ?? 0,
        poRevision: s.poRevision,
        items: s.items,
        action,
      });
      show(id, {
        ...result!,
        versions: [next, ...result!.versions.filter((r) => r.version !== next.version)],
      });
      await refetch();
    });
  }
  const rows = recap(s.items);
  return (
    <main className={css.page} inert={busy}>
      <div className={css.bar}>
        <button
          disabled={busy}
          onClick={() => {
            if (leave()) set(undefined);
          }}
        >
          ← Daftar PO
        </button>
        <h1>HPP · {s.number}</h1>
        {v ? (
          <select
            aria-label="Versi"
            value={version}
            onChange={(e) => {
              if (leave()) show(id, result, Number(e.target.value));
            }}
          >
            {result.versions.map((r, n) => (
              <option key={n} value={n}>
                Versi {r.version} · {status(r)}
              </option>
            ))}
          </select>
        ) : (
          <b>Draft baru</b>
        )}
        {dirty && <span className={css.warning}>Belum disimpan</span>}
      </div>
      <p>
        {s.customerName} · {s.date} · Invoice {s.invoiceNo}
      </p>
      <div className={css.bar}>
        {locked ? (
          version === 0 && (
            <button className={css.primary} disabled={busy} onClick={() => save('revise')}>
              Buat revisi
            </button>
          )
        ) : (
          <>
            <button disabled={busy || stale} className={css.primary} onClick={() => save('save')}>
              Simpan draft
            </button>
            <button disabled={busy || stale} onClick={() => save('final')}>
              Finalisasi
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    'Buat ulang dari PO dan master? Seluruh input manual di tampilan ini akan diganti, termasuk produk internal.',
                  )
                )
                  run(async () => {
                    const preview = await api.costs<Snapshot>('/' + id + '/preview');
                    set(preview);
                    load({ ...result, poRevision: preview.poRevision });
                    pick(0);
                    mark(true);
                  });
              }}
            >
              Ambil ulang data
            </button>
          </>
        )}
        <button onClick={() => window.print()}>Cetak / PDF</button>
        <button disabled={busy} onClick={() => run(() => excel(s, ver, stage))}>
          Unduh Excel
        </button>
      </div>
      {stale && (
        <div className={css.warning}>
          Data PO sudah berubah.{' '}
          {locked
            ? 'Versi ini tetap memakai data saat finalisasi.'
            : 'Ambil ulang data sebelum menyimpan. Simpan salinan Excel terlebih dahulu jika perlu.'}
        </div>
      )}
      <section className={css.card}>
        <h2>Rekap penjualan</h2>
        <div className="overflow-auto">
          <Grid rows={rows} />
        </div>
        <p>
          Admin, devaluasi dan EMKL sudah termasuk dalam HPP. Margin dihitung dari invoice dikurangi HPP.
          Produk internal tidak masuk rekap.
        </p>
      </section>
      <section className={css.card}>
        <div className={css.bar}>
          <h2>Rincian biaya</h2>
          <select aria-label="Produk" value={index} onChange={(e) => pick(Number(e.target.value))}>
            {s.items.map((x, n) => (
              <option key={n} value={n}>
                {n + 1}. {x.name}
                {x.internal ? ' (internal)' : ''}
              </option>
            ))}
          </select>
          {!locked && (
            <button
              onClick={() => {
                const name = prompt('Nama produk internal, misalnya Kentang Matang');
                if (name?.trim()) {
                  change([
                    ...s.items,
                    { internal: true, name: name.trim(), unit: 'kg', packs: 0, invoice: 0, costs: [] },
                  ]);
                  pick(s.items.length);
                }
              }}
            >
              + Produk internal
            </button>
          )}
          {!locked && item.internal && (
            <button
              onClick={() => {
                if (confirm('Hapus produk internal ini?')) {
                  change(s.items.filter((_, n) => n !== index));
                  pick(0);
                }
              }}
            >
              Hapus produk internal
            </button>
          )}
        </div>
        {locked ? (
          <Grid rows={detail(item)} />
        ) : (
          <>
            <div className={css.bar}>
              <label>
                Hasil ({item.unit})
                <input
                  type="number"
                  min="0"
                  value={item.packs}
                  onChange={(e) => edit({ packs: Number(e.target.value) })}
                />
              </label>
              {item.internal && (
                <label>
                  Satuan
                  <input value={item.unit} onChange={(e) => edit({ unit: e.target.value })} />
                </label>
              )}
              <b>
                HPP Rp{fmt(total)} ·{' '}
                {item.packs ? 'Rp' + fmt(total / item.packs) + ' / ' + item.unit : 'Lengkapi hasil'}
              </b>
            </div>
            <p>
              Periksa jumlah bahan, tenaga per sesi dan kemasan. Koreksi hasil hanya mengubah pembagi
              HPP. Sesuaikan jumlah biaya terkait secara manual. Harga kuning perlu diperiksa sebelum
              finalisasi.
            </p>
            <div className="overflow-auto">
              <table>
                <thead>
                  <tr>
                    {[
                      'Komponen',
                      'Tanggal',
                      'Jumlah',
                      'Satuan',
                      'Harga (Rp)',
                      'Biaya (Rp)',
                      'Sumber',
                      '',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {item.costs.map((c, n) => (
                    <tr
                      key={n}
                      className={c.source.startsWith('Periksa') || !c.price || !c.qty ? css.warning : ''}
                    >
                      <td>
                        <input
                          aria-label="Komponen"
                          className="w-44"
                          value={c.name}
                          onChange={(e) => update(n, { name: e.target.value, source: 'Periksa nama' })}
                        />
                        {c.source.startsWith('Periksa') && (
                          <div>
                            <select
                              className="w-44 mt-1"
                              value=""
                              aria-label="Cocokkan harga"
                              onChange={(e) => chooseCost(e.target.value, n)}
                            >
                              <option value="" disabled>
                                Pilih dari master
                              </option>
                              {options.map((m, j) => (
                                <option key={j} value={j}>
                                  {m.name} · {m.unit}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </td>
                      <td>
                        <input
                          aria-label="Tanggal"
                          type="date"
                          value={c.date}
                          onChange={(e) =>
                            update(n, { date: e.target.value, source: 'Periksa tanggal' })
                          }
                        />
                      </td>
                      <td>
                        <input
                          aria-label="Jumlah"
                          type="number"
                          step="any"
                          min="0"
                          className="w-24"
                          value={c.qty}
                          onChange={(e) => update(n, { qty: Number(e.target.value), source: c.source })}
                        />
                      </td>
                      <td>
                        <input
                          aria-label="Satuan"
                          className="w-20"
                          value={c.unit}
                          onChange={(e) => update(n, { unit: e.target.value, source: 'Periksa satuan' })}
                        />
                      </td>
                      <td>
                        <input
                          aria-label="Harga"
                          type="number"
                          step="any"
                          min="0"
                          className="w-32"
                          value={c.price}
                          onChange={(e) => update(n, { price: Number(e.target.value) })}
                        />
                      </td>
                      <td>{fmt(c.qty * c.price)}</td>
                      <td>
                        {c.source.startsWith('Periksa') && c.price > 0 ? (
                          <button onClick={() => update(n, { source: 'Diperiksa manual' })}>
                            Konfirmasi harga
                          </button>
                        ) : (
                          c.source
                        )}
                      </td>
                      <td>
                        <button
                          aria-label="Hapus baris"
                          onClick={() => edit({ costs: item.costs.filter((_, j) => n !== j) })}
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={css.bar}>
              <select aria-label="Tambah komponen" value="" onChange={(e) => chooseCost(e.target.value)}>
                <option value="" disabled>
                  + Tambah komponen
                </option>
                <option value="-1">Isi manual</option>
                {options.map((m, n) => (
                  <option key={n} value={n}>
                    {m.name} · {m.unit} · Rp{fmt(m.price)}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </section>
      {createPortal(
        <div className={css.print}>
          <style>{'@media print{@page{size:A4 landscape;margin:10mm}}'}</style>
          {[rows, ...s.items.map(detail)].map((grid, n) => (
            <section key={n}>
              <h2>
                HPP {s.number} ·{' '}
                {n ? s.items[n - 1].name + (s.items[n - 1].internal ? ' (internal)' : '') : 'Rekap'} ·{' '}
                {stage} v{ver}
              </h2>
              <p>
                {s.customerName} · {s.date} · {s.invoiceNo}
              </p>
              <Grid rows={grid} />
            </section>
          ))}
        </div>,
        document.body,
      )}
    </main>
  );
}
