'use client';
import { useState, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/utils';
import {
  fmt,
  groups,
  groupOf,
  pending,
  type Group,
  type Method,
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
import StageEditor from './StageEditor';
import { stagedItem } from '@/lib/costs';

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
function Breakdown({ item }: { item: Item }) {
  if (item.flow)
    return (
      <div className="overflow-auto">
        <Grid rows={detail(item)} />
      </div>
    );
  const total = sum([item]);
  return (
    <>
      {(Object.keys(groups) as Group[]).map((group) => {
        const costs = item.costs.filter((c) => groupOf(c) === group);
        if (!costs.length) return null;
        const rows = detail({ ...item, costs }).slice(0, -2);
        rows.push(['Subtotal', '', '', '', '', costs.reduce((acc, c) => acc + c.price * c.qty, 0), '']);
        return (
          <div key={group} className={css.section}>
            <h3 className="font-semibold">{groups[group]}</h3>
            <div className="overflow-auto">
              <Grid rows={rows} />
            </div>
          </div>
        );
      })}
      {!item.costs.length && <p>Belum ada biaya untuk produk ini.</p>}
      <div className={css.summaryLine}>
        <span>
          Hasil{' '}
          <b>
            {fmt(item.packs)} {item.unit}
          </b>
        </span>
        <span>
          Total HPP <b>Rp{fmt(total)}</b>
        </span>
        <span>
          HPP / {item.unit} <b>{item.packs ? 'Rp' + fmt(total / item.packs) : '—'}</b>
        </span>
      </div>
    </>
  );
}
type View = 'recap' | 'all' | number;
type Result = { versions: Version[]; preview: Snapshot; poRevision: number };
const methodName = (m?: Method) =>
  m === 'manual' ? 'Manual' : m === 'auto' ? 'Otomatis' : 'Data tersimpan';
const status = (v?: Pick<Version, 'finalized'>) =>
  !v ? 'Belum dibuat' : v.finalized ? 'Final' : 'Draft';
export default function Page() {
  const { data, isError, refetch } = useQuery({
    queryKey: ['costOrders'],
    queryFn: () => api.costs<Order[]>(),
  });
  const { data: master } = useQuery({
    queryKey: ['costMaster'],
    queryFn: () => api.costs<Master>('/master'),
  });
  const [creating, create] = useState<Order>();
  const [view, setView] = useState<View>('recap');
  const [search, findProduct] = useState('');
  const strip = useRef<HTMLDivElement>(null);
  function scrollTabs(direction: number) {
    const el = strip.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  }
  const navigation = useRef<HTMLElement>(null);
  const index = typeof view === 'number' ? view : 0;
  function selectItem(next: View) {
    setView(next);
    findProduct('');
    requestAnimationFrame(() => {
      const nav = navigation.current;
      if (!nav) return;
      const tab = nav.querySelector<HTMLElement>('button[aria-current="page"]');
      tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start' });
    });
  }
  function begin(o: Order, method?: Method) {
    run(async () =>
      show(o.id, await api.costs<Result>('/' + o.id + (method ? '?method=' + method : ''))),
    );
  }
  const [q, query] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState(''),
    [filter, select] = useState('');
  const [id, open] = useState(''),
    [result, load] = useState<Result>(),
    [version, choose] = useState(0);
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
    create(undefined);
    setView('recap');
    findProduct('');
    open(key);
    load(r);
    choose(n);
    set(r.versions[n]?.snapshot ?? r.preview);
    mark(false);
  }
  function leave() {
    return !dirty || confirm('Tinggalkan perubahan yang belum disimpan?');
  }
  if (creating)
    return (
      <main className={css.page} inert={busy}>
        <div className={css.bar}>
          <button onClick={() => create(undefined)}>← Daftar PO</button>
          <h1>Buat HPP · {creating.number}</h1>
        </div>
        <p>
          {creating.customerName} · {creating.products.length} produk · {creating.date}
        </p>
        <section className={css.card}>
          <h2>Pilih metode pengisian</h2>
          <p>
            Kedua metode memakai produk dan invoice dari PO Customer. Kamu bisa mengoreksi biaya sebelum
            finalisasi.
          </p>
          <div className={css.choices}>
            <button onClick={() => begin(creating, 'auto')}>
              <b>Otomatis</b>
              <span>
                Ambil hasil packing, bahan dan tenaga dari laporan. Gunakan BOM kemasan dan tarif yang
                tersedia, lalu periksa estimasi.
              </span>
            </button>
            <button onClick={() => begin(creating, 'manual')}>
              <b>Manual</b>
              <span>
                Masukkan hasil dan biaya per produk dari catatan atau Excel. Bisa dimulai tanpa laporan
                produksi dan packing.
              </span>
            </button>
          </div>
        </section>
      </main>
    );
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
                  {['PO', 'Tanggal', 'Customer', 'Produk lengkap', 'Metode', 'Status', ''].map((x) => (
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
                    <td>
                      {o.latest?.complete ?? 0} / {o.latest?.count ?? o.products.length}
                    </td>
                    <td>{o.latest ? methodName(o.latest.method) : '—'}</td>
                    <td>{status(o.latest)}</td>
                    <td>
                      <button disabled={busy} onClick={() => (o.latest ? begin(o) : create(o))}>
                        {o.latest ? (o.latest.finalized ? 'Detail' : 'Lanjutkan') : 'Buat HPP'}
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
  function chooseCost(value: string, group: Group, row?: number) {
    const m = options[Number(value)];
    const date = (row === undefined ? '' : item.costs[row].date) || s.date;
    run(async () => {
      const value = m
        ? await api.costs<Pick<Component, 'source' | 'price'>>(
            '/price/' + ('category' in m ? 'product' : 'rate') + '/' + m.id + '/' + date,
          )
        : { price: 0, source: 'Manual' };
      const fields = {
        group,
        origin: 'Input manual',
        name: m?.name ?? '',
        unit: m?.unit ?? { material: 'kg', packaging: 'pcs', labor: 'orang', other: 'pack' }[group],
        date,
        ...value,
      };
      if (row !== undefined) update(row, fields);
      else edit({ costs: [...item.costs, { ...fields, qty: 1 }] });
    });
  }
  function save(action: string, advance = false) {
    if (action === 'final') {
      const incomplete = s.items.findIndex((i) => pending(i));
      if (incomplete >= 0) {
        selectItem(incomplete);
        alert(s.items[incomplete].name + ' · ' + pending(s.items[incomplete]));
        return;
      }
    }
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
        method: s.method,
        items: s.items,
        action,
      });
      show(id, {
        ...result!,
        versions: [next, ...result!.versions.filter((r) => r.version !== next.version)],
      });
      if (advance && index + 1 < s.items.length) selectItem(index + 1);
      else if (action === 'save') selectItem(view);
      else window.scrollTo(0, 0);
      await refetch();
    });
  }
  const rows = recap(s.items);
  const summary = rows.at(-1)!;
  const remaining = s.items.filter((i) => pending(i)).length;
  const sections = Object.keys(groups) as Group[];
  const matches = s.items
    .map((line, n) => ({ line, n }))
    .filter(({ line }) => line.name.toLowerCase().includes(search.trim().toLowerCase()));
  const manual = s.method === 'manual';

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
        {s.customerName} · {s.date} · Invoice {s.invoiceNo} · {methodName(s.method)}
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
              onClick={() => {
                const method = manual ? 'auto' : 'manual';
                if (
                  !confirm(
                    'Mulai ulang dengan metode ' +
                      methodName(method) +
                      '? Semua hasil dan biaya di layar akan diganti, termasuk produk internal. Draft tersimpan hanya berubah setelah disimpan kembali.',
                  )
                )
                  return;
                run(async () => {
                  const preview = await api.costs<Snapshot>('/' + id + '/preview?method=' + method);
                  show(id, { ...result, poRevision: preview.poRevision, preview });
                  set(preview);
                  mark(true);
                });
              }}
            >
              {manual ? 'Mulai ulang otomatis' : 'Mulai ulang manual'}
            </button>
            {(!manual || stale) && (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      manual
                        ? 'Sinkronkan invoice dan produk dari PO? Biaya dipertahankan untuk nama produk yang sama dan unik. Unduh Excel dahulu untuk mencadangkan baris yang dihapus atau berganti nama.'
                        : 'Buat ulang dari PO dan master? Seluruh input manual di tampilan ini akan diganti, termasuk produk internal.',
                    )
                  )
                    run(async () => {
                      const preview = await api.costs<Snapshot>(
                        '/' + id + '/preview?method=' + (s.method ?? 'auto'),
                      );
                      if (manual) {
                        const sales = s.items.filter((i) => !i.internal);
                        for (const fresh of preview.items) {
                          const byId = sales.find((i) => fresh.lineId && i.lineId === fresh.lineId);
                          if (byId) {
                            fresh.packs = byId.packs;
                            fresh.costs = byId.costs;
                            fresh.flow = byId.flow
                              ? { ...byId.flow, cartonSize: fresh.flow!.cartonSize }
                              : undefined;
                            continue;
                          }
                          const matching = sales.filter((i) => !i.lineId && i.name === fresh.name);
                          if (
                            matching.length === 1 &&
                            preview.items.filter((i) => i.name === fresh.name).length === 1
                          ) {
                            fresh.packs = matching[0].packs;
                            fresh.costs = matching[0].costs;
                            fresh.flow = matching[0].flow
                              ? { ...matching[0].flow, cartonSize: fresh.flow!.cartonSize }
                              : undefined;
                          } else if (matching.length) {
                            alert(
                              'Nama produk ganda tidak bisa dicocokkan. Unduh Excel lalu mulai ulang untuk mengisi kembali.',
                            );
                            return;
                          }
                        }
                        preview.items.push(...s.items.filter((i) => i.internal));
                      }
                      setView('recap');
                      findProduct('');
                      set(preview);
                      load({ ...result, poRevision: preview.poRevision });

                      mark(true);
                    });
                }}
              >
                {manual ? 'Sinkronkan PO' : 'Ambil ulang data'}
              </button>
            )}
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
            : manual
              ? 'Sinkronkan PO sebelum menyimpan.'
              : 'Ambil ulang data sebelum menyimpan. Simpan salinan Excel terlebih dahulu jika perlu.'}
        </div>
      )}
      <div className={css.stats}>
        {['Invoice', 'Total HPP', 'Margin', 'Margin (%)'].map((label, n) => {
          const val = summary[[4, 3, 5, 6][n]];
          return (
            <div key={label}>
              <span>
                {label}
                {remaining && n > 0 ? ' sementara' : ''}
              </span>
              <strong>
                {typeof val === 'number' ? (n === 3 ? fmt(val) + '%' : 'Rp' + fmt(val)) : '—'}
              </strong>
            </div>
          );
        })}
      </div>
      <nav ref={navigation} className={css.sheets} aria-label="Lembar HPP">
        <div className={css.bar}>
          <button
            aria-current={view === 'recap' ? 'page' : undefined}
            onClick={() => selectItem('recap')}
          >
            Rekap
          </button>
          <button aria-current={view === 'all' ? 'page' : undefined} onClick={() => selectItem('all')}>
            Tampilkan semua produk
          </button>
          <input
            type="search"
            placeholder="Cari produk dalam PO…"
            aria-label="Cari produk dalam PO"
            value={search}
            onChange={(e) => findProduct(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches.length) selectItem(matches[0].n);
              if (e.key === 'Escape') findProduct('');
            }}
          />
          <span className="text-xs text-slate-600">
            {s.items.length - remaining}/{s.items.length} lengkap
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button aria-label="Geser tab ke kiri" onClick={() => scrollTabs(-1)}>
            <ChevronLeft size={16} />
          </button>
          <div className={css.tabs} ref={strip}>
            {matches.map(({ line, n }) => {
              const issue = pending(line);
              return (
                <button
                  key={n}
                  title={issue || 'Lengkap'}
                  aria-current={view === n ? 'page' : undefined}
                  onClick={() => selectItem(n)}
                >
                  <span className={issue ? css.amber : css.green} aria-hidden="true" />
                  {n + 1}. {line.name}
                  {line.internal ? ' · Internal' : ''}
                  <span className="sr-only"> · {issue || 'Lengkap'}</span>
                </button>
              );
            })}
            {!matches.length && <p>Tidak ada produk yang cocok.</p>}
          </div>
          <button aria-label="Geser tab ke kanan" onClick={() => scrollTabs(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className={css.green} /> Lengkap <span className={css.amber} /> Perlu dilengkapi
        </div>
      </nav>
      {view === 'recap' ? (
        <>
          <section className={css.card}>
            <div className={css.bar}>
              <h2>
                Produk · {s.items.length - remaining}/{s.items.length} lengkap
              </h2>
              {!locked && !s.items.some((i) => i.flow) && (
                <button
                  onClick={() => {
                    const name = prompt('Nama produk internal, misalnya Kentang Matang');
                    if (name?.trim()) {
                      change([
                        ...s.items,
                        {
                          internal: true,
                          name: name.trim(),
                          unit: 'kg',
                          packs: 0,
                          invoice: 0,
                          costs: [],
                        },
                      ]);
                      selectItem(s.items.length);
                    }
                  }}
                >
                  + Produk internal
                </button>
              )}
            </div>
            <p>
              {locked
                ? 'Pilih rincian untuk melihat biaya setiap produk.'
                : manual
                  ? 'Buka produk untuk mengisi hasil dan biaya. Periksa biaya akhir sebelum finalisasi.'
                  : 'Periksa hasil packing dan rincian biaya per produk. Lengkapi baris kuning dan EMKL.'}
            </p>
            <div className="overflow-auto">
              <table>
                <thead>
                  <tr>
                    {[
                      'Produk',
                      'Tahap tercatat',
                      'Hasil',
                      'HPP / satuan',
                      'HPP / karton',
                      'Total HPP',
                      'Kelengkapan',
                      '',
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matches.map(({ line, n }) => {
                    const recorded = line.flow?.stages.filter((t) => t.manual ? t.manual.net > 0 && t.manual.rate > 0 : t.days.length).length;
                    const subtotal = sum([line]),
                      issue = pending(line);
                    return (
                      <tr key={n}>
                        <td>
                          <button className={css.link} onClick={() => selectItem(n)}>
                            {line.name}
                          </button>
                          {line.internal ? ' · Internal' : ''}
                          {line.flow?.manualPerPack != null && <div className="text-xs text-slate-600">HPP final manual</div>}
                        </td>
                        <td>
                          {line.flow ? (
                            <div className={css.bar}>
                              <progress
                                aria-label="Tahap tercatat"
                                max={line.flow.stages.length}
                                value={recorded}
                              />
                              {recorded}/
                              {line.flow.stages.length}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {fmt(line.packs)} {line.unit}
                        </td>
                        <td>
                          {line.packs && line.costs.length
                            ? 'Rp' + fmt(subtotal / line.packs)
                            : '—'}
                        </td>
                        <td>
                          {line.flow && line.packs > 0 && line.costs.length
                            ? 'Rp' + fmt((subtotal / line.packs) * line.flow.cartonSize)
                            : '—'}
                        </td>
                        <td>{line.costs.length ? 'Rp' + fmt(subtotal) : '—'}</td>
                        <td>
                          <span className={issue ? css.warning : css.good}>
                            {issue || 'Lengkap'}
                          </span>
                        </td>
                        <td>
                          <button onClick={() => selectItem(n)}>
                            {locked ? 'Rincian' : line.costs.length ? 'Edit biaya' : 'Input biaya'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <section className={css.card}>
            <h2>Rekap penjualan</h2>
            <div className="overflow-auto">
              <Grid rows={rows} />
            </div>
            <p>Admin, devaluasi dan EMKL sudah termasuk dalam HPP. Produk internal tidak masuk rekap.</p>
          </section>
        </>
      ) : view === 'all' ? (
        <>
          {matches.map(({ line, n }) => (
            <section key={n} className={css.card}>
              <div className={css.bar}>
                <h2>
                  {n + 1}. {line.name}
                  {line.internal ? ' · Internal' : ''}
                </h2>
                <span className={pending(line) ? css.warning : css.good}>
                  {pending(line) || 'Lengkap'}
                </span>
                {!locked && (
                  <button onClick={() => selectItem(n)}>
                    {line.costs.length ? 'Edit biaya' : 'Input biaya'}
                  </button>
                )}
                <button
                  className="ml-auto"
                  onClick={() => navigation.current?.scrollIntoView({ block: 'start' })}
                >
                  ↑ Kembali ke tab
                </button>
              </div>
              <Breakdown item={line} />
            </section>
          ))}
        </>
      ) : (
        <section className={css.card} key={index}>
          <div className={css.bar}>
            <h2>
              {index + 1}. {item.name}
            </h2>
            {!locked && pending(item) && <span className={css.warning}>{pending(item)}</span>}
            {!locked && item.internal && (
              <button
                onClick={() => {
                  if (confirm('Hapus produk internal ini?')) {
                    change(s.items.filter((_, n) => n !== index));

                    setView('recap');
                    findProduct('');
                  }
                }}
              >
                Hapus produk internal
              </button>
            )}
          </div>
          {item.flow ? (
            <>
              <StageEditor
                flow={item.flow}
                invoice={item.invoice}
                busy={busy}
                date={s.date}
                locked={locked}
                master={master}
                run={run}
                change={(flow) => edit(stagedItem(flow))}
              />
              {!locked && (
                <div className={css.bar}>
                  <button disabled={stale} onClick={() => save('save')}>
                    Simpan draft
                  </button>
                  {index + 1 < s.items.length && (
                    <button disabled={stale} onClick={() => save('save', true)}>
                      Simpan &amp; produk selanjutnya
                    </button>
                  )}
                </div>
              )}
            </>
          ) : locked ? (
            <Breakdown item={item} />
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
                {manual || item.internal
                  ? 'Masukkan hasil, lalu tambahkan biaya dengan mengetik sendiri atau memilih dari master.'
                  : 'Jumlah berasal dari laporan atau BOM. Harga mengikuti riwayat pada tanggal pemakaian. Jika hasil diubah, sesuaikan jumlah tiap biaya secara manual.'}{' '}
                {item.internal
                  ? 'Salin biaya per satuan ke produk yang menggunakannya.'
                  : 'Tambahkan EMKL di Biaya lainnya.'}
              </p>
              {sections.map((group) => {
                const entries = item.costs
                  .map((c, n) => ({ c, n }))
                  .filter(({ c }) => groupOf(c) === group);
                const matches = options
                  .map((m, j) => ({ m, j }))
                  .filter(({ m }) =>
                    'category' in m
                      ? (m.category === 'Kemasan' ? 'packaging' : 'material') === group
                      : (/tenaga/i.test(m.name) || ['male', 'female'].includes(m.basis)
                          ? 'labor'
                          : 'other') === group,
                  );
                return (
                  <div key={group} className={css.section}>
                    <div className={css.bar}>
                      <h2>{groups[group]}</h2>
                      <b>Rp{fmt(entries.reduce((v, { c }) => v + c.price * c.qty, 0))}</b>
                      <button onClick={() => chooseCost('-1', group)}>
                        + Tambah {groups[group].toLowerCase()}
                      </button>
                      {!!matches.length && (
                        <select
                          aria-label={'Master ' + groups[group]}
                          value=""
                          onChange={(e) => chooseCost(e.target.value, group)}
                        >
                          <option value="" disabled>
                            Pilih dari master
                          </option>
                          {matches.map(({ m, j }) => (
                            <option key={j} value={j}>
                              {m.name} · {m.unit}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {!!entries.length && (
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
                            {entries.map(({ c, n }) => (
                              <tr
                                key={n}
                                className={
                                  c.source.startsWith('Periksa') || !c.price || !c.qty ? css.warning : ''
                                }
                              >
                                <td>
                                  <input
                                    aria-label="Komponen"
                                    className="w-44"
                                    value={c.name}
                                    onChange={(e) =>
                                      update(n, {
                                        name: e.target.value,
                                        source: c.source === 'Manual' ? 'Manual' : 'Periksa nama',
                                      })
                                    }
                                  />
                                  <div>
                                    <select
                                      aria-label="Kelompok"
                                      value={group}
                                      onChange={(e) =>
                                        update(n, { ...c, group: e.target.value as Group })
                                      }
                                    >
                                      {sections.map((g) => (
                                        <option key={g} value={g}>
                                          {groups[g]}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  {c.source.startsWith('Periksa') && (
                                    <div>
                                      <select
                                        className="w-44 mt-1"
                                        value=""
                                        aria-label="Cocokkan harga"
                                        onChange={(e) => chooseCost(e.target.value, group, n)}
                                      >
                                        <option value="" disabled>
                                          Pilih dari master
                                        </option>
                                        {matches.map(({ m, j }) => (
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
                                      update(n, {
                                        date: e.target.value,
                                        source: c.source === 'Manual' ? 'Manual' : 'Periksa tanggal',
                                      })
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
                                    onChange={(e) =>
                                      update(n, {
                                        qty: Number(e.target.value),
                                        origin: 'Jumlah manual',
                                        source: c.source,
                                      })
                                    }
                                  />
                                </td>
                                <td>
                                  <input
                                    aria-label="Satuan"
                                    className="w-20"
                                    value={c.unit}
                                    onChange={(e) =>
                                      update(n, {
                                        unit: e.target.value,
                                        source: c.source === 'Manual' ? 'Manual' : 'Periksa satuan',
                                      })
                                    }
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
                                  {c.origin && <div>{c.origin}</div>}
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
                    )}
                  </div>
                );
              })}
              <div className={css.bar}>
                <b>
                  Total Rp{fmt(total)} · HPP / {item.unit}{' '}
                  {item.packs ? 'Rp' + fmt(total / item.packs) : '—'}
                </b>
                <button disabled={stale} onClick={() => save('save')}>
                  Simpan draft
                </button>
                {index + 1 < s.items.length && (
                  <button className={css.primary} disabled={stale} onClick={() => save('save', true)}>
                    Simpan &amp; produk selanjutnya
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      )}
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
