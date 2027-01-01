'use client';
import Insights from './Insights';
import { Fragment, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { fmt, groups, type Master } from '@/lib/costs';
import {
  calculate,
  flowIssue,
  feeIndex,
  feeNames,
  type Charge,
  type Day,
  type Flow,
  type Stage,
} from '@/lib/stage-cost';
import css from './style.module.css';

type Props = {
  flow: Flow;
  invoice: number;
  busy: boolean;
  date: string;
  master?: Master;
  locked: boolean;
  change: (value: Flow) => void;
  run: (f: () => Promise<void>) => void;
};
const money = (value: number) => 'Rp ' + fmt(value);
const chargeGroup = (c: Charge) => (c.group && Object.hasOwn(groups, c.group) ? c.group : 'other');
const blank = (date: string, activity: string): Day => ({
  date,
  activity,
  output: 0,
  loss: 0,
  used: 0,
  costs: [],
});
function resetUsage(stage: Stage): Stage {
  return {
    ...stage,
    manual: stage.manual ? { ...stage.manual, used: 0 } : undefined,
    days: stage.days.map((d) => ({ ...d, used: 0 })),
  };
}
function Quantity({
  value,
  label,
  onChange,
  locked,
}: {
  value: number;
  label: string;
  onChange: (v: number) => void;
  locked: boolean;
}) {
  return locked ? (
    <b>{fmt(value)}</b>
  ) : (
    <input
      aria-label={label}
      type="number"
      className="w-32"
      min={0}
      step="any"
      value={value || ''}
      placeholder="0"
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}
export default function StageEditor({
  flow: saved,
  invoice,
  busy,
  date,
  master,
  locked,
  change,
  run,
}: Props) {
  const [selected, select] = useState(0);
  const [detail, showDetail] = useState<number | null>(null);
  const [draft, setDraft] = useState<Day | null>(null);

  const steps = useRef<HTMLElement>(null);
  const [entry, expand] = useState<number | null>(null);
  const flow = draft
    ? {
        ...saved,
        stages: saved.stages.map((s, i) => {
          if (i !== selected) return s;
          const days = s.days.slice();
          days[entry ?? days.length] = draft;
          return { ...s, days };
        }),
      }
    : saved;
  const { stages, fees, packs, automaticPerPack, perPack } = calculate(flow);
  const manual = flow.manualPerPack != null;
  const issue = flowIssue(flow);
  function editEntry(i: number) {
    expand(i);
    setDraft(stage.days[i] ?? blank(stage.days.at(-1)?.date || date, stage.name));
  }
  function close() {
    setDraft(null);
    expand(null);
  }
  const index = Math.min(selected, stages.length);
  const product = index === stages.length;
  const packing = index === stages.length - 1;
  const stage = flow.stages[index];
  const summary = stages[index];
  const prev = stages[index - 1];
  const day = entry === null ? undefined : stage?.days[entry];
  const result = entry === null ? undefined : summary?.days[entry];
  const options = [
    ...(master?.materials ?? []),
    ...(master?.rates.filter((r) => r.active && feeIndex(r.name) < 0) ?? []),
  ];
  function open(n: number) {
    select(n);
    showDetail(null);
    steps.current?.children[n]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    expand(null);
  }
  function patch(fields: Partial<Stage>) {
    change({
      ...flow,
      stages: flow.stages.map((s, i) => (i === index ? { ...s, ...fields } : s)),
    });
  }
  function editDay(fields: Partial<Day>) {
    setDraft((d) => (d ? { ...d, ...fields } : null));
  }
  function updateCharge(i: number, fields: Partial<Charge>) {
    if (product)
      change({
        ...flow,
        fees: flow.fees.map((c, j) => (j === i ? { ...c, ...fields } : c)),
      });
    else if (day)
      editDay({
        costs: day.costs.map((c, j) => (j === i ? { ...c, ...fields } : c)),
      });
  }
  function insert(at: number) {
    const name = prompt('Nama tahap produksi, misalnya Kerupuk Mentah');
    if (!name?.trim()) return;
    if (
      (flow.stages[at].manual?.used || flow.stages[at].days.some((d) => d.used)) &&
      !confirm(
        'Hubungan tahap berubah. Isi ulang jumlah pemakaian pada ' + flow.stages[at].name + '?',
      )
    )
      return;
    const next = flow.stages.slice();
    next[at] = resetUsage(next[at]);
    next.splice(at, 0, { name: name.trim(), unit: 'kg', days: [] });
    change({ ...flow, stages: next });
    open(at);
  }
  function remove() {
    if (
      !confirm(
        'Hapus ' +
          stage.name +
          ' beserta semua harinya? Jumlah pemakaian di tahap berikutnya akan dikosongkan.',
      )
    )
      return;
    const next = flow.stages.filter((_, i) => i !== index);
    next[index] = resetUsage(next[index]);
    change({ ...flow, stages: next });
    open(index);
  }
  function masterPrice(m: (typeof options)[number], when: string) {
    return api.costs<Pick<Charge, 'price' | 'source'>>(
      '/price/' + ('category' in m ? 'product' : 'rate') + '/' + m.id + '/' + when,
    );
  }
  function addCost(value: string, replace?: number) {
    if (!day) return;
    const m = options[Number(value)];
    run(async () => {
      const cost: Charge = m
        ? {
            name: m.name,
            unit: m.unit,
            qty: 1,
            date: day.date,
            group:
              'category' in m
                ? m.category === 'Kemasan'
                  ? 'packaging'
                  : 'material'
                : /tenaga/i.test(m.name)
                  ? 'labor'
                  : 'other',
            ...(await masterPrice(m, day.date)),
          }
        : {
            name: '',
            unit: packing ? 'pcs' : 'kg',
            price: 0,
            qty: 1,
            date: day.date,
            group: packing ? 'packaging' : 'material',
            source: 'Manual',
          };
      if (replace !== undefined) updateCharge(replace, { ...cost, qty: day.costs[replace].qty });
      else editDay({ costs: [...day.costs, cost] });
    });
  }
  function charges(rows: Charge[], group?: string) {
    return (
      <div className="overflow-auto">
        <table>
          <thead>
            <tr>
              {[
                product ? 'Biaya akhir' : 'Komponen',
                product ? 'Tanggal tarif' : 'Kelompok',
                'Jumlah',
                'Satuan',
                'Harga (Rp)',
                'Total (Rp)',
                'Sumber',
                '',
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c, i) => {
              if (group && chargeGroup(c) !== group) return null;
              const rate = master?.rates.find(
                (r) => r.active && feeIndex(r.name) === i && ['carton', 'pack'].includes(r.basis),
              );
              const extra = product && i >= feeNames.length;
              const check = c.source.startsWith('Periksa');
              return (
                <tr key={i} className={check || !c.price || !c.qty ? css.warning : ''}>
                  <td>
                    {(product && !extra) || locked ? (
                      c.name
                    ) : (
                      <input
                        aria-label="Komponen"
                        className="w-44"
                        maxLength={250}
                        value={c.name}
                        onChange={(e) =>
                          updateCharge(i, {
                            name: e.target.value,
                            source: c.source === 'Manual' ? 'Manual' : 'Periksa nama',
                          })
                        }
                      />
                    )}
                  </td>
                  <td>
                    {product ? (
                      locked ? (
                        c.date
                      ) : (
                        <input
                          type="date"
                          aria-label={'Tanggal ' + c.name}
                          value={c.date}
                          onChange={(e) => {
                            if (e.target.value)
                              updateCharge(i, {
                                date: e.target.value,
                                source: extra ? 'Manual' : 'Periksa tanggal',
                              });
                          }}
                        />
                      )
                    ) : locked ? (
                      groups[c.group as keyof typeof groups]
                    ) : (
                      <select
                        aria-label="Kelompok"
                        value={c.group}
                        onChange={(e) => updateCharge(i, { group: e.target.value })}
                      >
                        {Object.entries(groups).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td>
                    <Quantity
                      label="Jumlah"
                      value={c.qty}
                      locked={locked || product}
                      onChange={(qty) => updateCharge(i, { qty, origin: 'Jumlah manual' })}
                    />
                  </td>
                  <td>
                    {locked ? (
                      c.unit
                    ) : product ? (
                      <select
                        aria-label={'Satuan ' + c.name}
                        value={c.unit}
                        onChange={(e) =>
                          updateCharge(i, {
                            unit: e.target.value,
                            source: extra ? 'Manual' : 'Periksa satuan',
                          })
                        }
                      >
                        <option>pack</option>
                        <option>karton</option>
                      </select>
                    ) : (
                      <input
                        aria-label="Satuan"
                        className="w-20"
                        value={c.unit}
                        onChange={(e) =>
                          updateCharge(i, {
                            unit: e.target.value,
                            source: c.source === 'Manual' ? 'Manual' : 'Periksa satuan',
                          })
                        }
                      />
                    )}
                  </td>
                  <td>
                    <Quantity
                      label={'Harga ' + c.name}
                      locked={locked}
                      value={c.price}
                      onChange={(price) => updateCharge(i, { price, source: 'Manual' })}
                    />
                  </td>
                  <td>{fmt(c.qty * c.price)}</td>
                  <td>
                    {c.origin && <div>{c.origin}</div>}
                    {c.source}
                    {!locked && !product && check && (
                      <div>
                        <select
                          className="w-40"
                          value=""
                          aria-label="Cocokkan harga"
                          onChange={(e) => addCost(e.target.value, i)}
                        >
                          <option disabled value="">
                            Pilih dari master
                          </option>
                          {options.map((o, j) => (
                            <option key={j} value={j}>
                              {o.name} · {o.unit}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {!locked &&
                      !product &&
                      prev &&
                      day &&
                      c.group === 'material' &&
                      c.unit.toLowerCase() === prev.unit.toLowerCase() && (
                        <div>
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  'Pindahkan ' +
                                    fmt(c.qty) +
                                    ' ' +
                                    c.unit +
                                    ' dari ' +
                                    c.name +
                                    ' ke pemakaian ' +
                                    prev.name +
                                    '? Harga akan mengikuti HPP tahap sebelumnya.',
                                )
                              )
                                editDay({
                                  used: day.used + c.qty,
                                  costs: rows.filter((_, j) => j !== i),
                                });
                            }}
                          >
                            Pakai hasil tahap sebelumnya
                          </button>
                        </div>
                      )}
                    {!locked && check && c.price > 0 && (
                      <div>
                        <button onClick={() => updateCharge(i, { source: 'Diperiksa manual' })}>
                          Konfirmasi harga
                        </button>
                      </div>
                    )}
                  </td>
                  <td>
                    {!locked &&
                      (extra ? (
                        <button
                          onClick={() =>
                            change({ ...flow, fees: flow.fees.filter((_, j) => j !== i) })
                          }
                        >
                          Hapus
                        </button>
                      ) : product ? (
                        rate && (
                          <button
                            onClick={() =>
                              run(async () =>
                                updateCharge(i, {
                                  unit: rate.basis === 'pack' ? 'pack' : 'karton',
                                  ...(await masterPrice(rate, c.date)),
                                }),
                              )
                            }
                          >
                            Gunakan harga master
                          </button>
                        )
                      ) : (
                        <button onClick={() => editDay({ costs: rows.filter((_, j) => j !== i) })}>
                          Hapus
                        </button>
                      ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <>
      <nav ref={steps} className={css.steps} aria-label="Tahap produksi">
        {[...stages.map((s) => s.name), 'HPP Final Produk'].map((name, i) => {
          const t = stages[i];
          const status = t
            ? t.manual
              ? t.net > 0 && t.rate > 0 && t.left >= 0 && (!i || t.manual.used > 0)
                ? 'Manual · ' + fmt(t.net) + ' ' + t.unit
                : 'Lengkapi manual'
              : !t.days.length
                ? 'Belum diisi'
                : t.left < 0 ||
                    t.net <= 0 ||
                    t.cost <= 0 ||
                    t.days.some((d) =>
                      d.costs.some((c) => !c.price || c.source.startsWith('Periksa')),
                    )
                  ? 'Periksa data'
                  : fmt(t.net) + ' ' + t.unit
            : issue
              ? 'Belum lengkap'
              : 'Lengkap';
          return (
            <button key={i} aria-current={index === i ? 'step' : undefined} onClick={() => open(i)}>
              <span>{i + 1}</span>
              <div>
                {name || 'Tahap baru'}
                <small>{status}</small>
              </div>
            </button>
          );
        })}
      </nav>
      {product ? (
        <>
          <h2>HPP Final Produk</h2>
          <div className={css.summaryLine}>
            <span>
              HPP Final Packing <b>{money(prev.cost)}</b>
            </span>
            <span>
              {fmt(packs)} pack · {flow.cartonSize} pack/karton
            </span>
          </div>
          <div className={css.bar}>
            <h3 className="font-semibold">Biaya akhir</h3>
            {!locked && fees.length < 100 && (
              <button
                className="ml-auto"
                onClick={() =>
                  change({
                    ...flow,
                    fees: [
                      ...flow.fees,
                      {
                        name: '',
                        date: fees[0]?.date || date,
                        unit: 'pack',
                        price: 0,
                        qty: 0,
                        group: 'other',
                        source: 'Manual',
                      },
                    ],
                  })
                }
              >
                + Tambah biaya akhir
              </button>
            )}
          </div>
          <p>
            Jumlah mengikuti hasil packing. Pilih tarif per pack atau per karton untuk setiap biaya.
          </p>
          {charges(fees)}
          <section className={css.finish}>
            <h3 className="font-semibold">Metode HPP Final Produk</h3>
            <div className={css.bar}>
              {locked ? (
                <b>{manual ? 'Manual' : 'Otomatis'}</b>
              ) : (
                <>
                  <button
                    aria-pressed={!manual}
                    className={!manual ? css.primary : ''}
                    onClick={() => change({ ...flow, manualPerPack: undefined })}
                  >
                    Otomatis
                  </button>
                  <button
                    aria-pressed={manual}
                    className={manual ? css.primary : ''}
                    onClick={() => {
                      if (!manual) change({ ...flow, manualPerPack: 0 });
                    }}
                  >
                    Manual
                  </button>
                </>
              )}
              {manual && (
                <label>
                  HPP manual (Rp / pack)
                  <Quantity
                    label="HPP manual per pack"
                    value={perPack}
                    locked={locked}
                    onChange={(manualPerPack) => change({ ...flow, manualPerPack })}
                  />
                </label>
              )}
            </div>
            <p>
              {manual
                ? 'Masukkan nilai akhir termasuk semua biaya. Perubahan biaya hanya memperbarui pembanding otomatis.'
                : 'HPP mengikuti biaya packing dan seluruh biaya akhir.'}
            </p>
            {manual && (
              <div className={css.summaryLine}>
                <span>
                  Otomatis / pack <b>{packs > 0 ? money(automaticPerPack) : '—'}</b>
                </span>
                <span>
                  Selisih / pack{' '}
                  <b>
                    {packs > 0 && perPack > 0
                      ? (perPack > automaticPerPack ? '+' : '') + money(perPack - automaticPerPack)
                      : '—'}
                  </b>
                </span>
                <span>
                  Digunakan / pack <b>{perPack > 0 ? money(perPack) : '—'}</b>
                </span>
              </div>
            )}
          </section>
          <Insights invoice={invoice} flow={flow} issue={issue} />
        </>
      ) : (
        <>
          {!locked && (
            <details className={css.settings} key={index}>
              <summary>Atur tahapan produksi</summary>
              <div className={css.bar}>
                <button onClick={() => insert(stages.length - 1)}>
                  + Tambah tahap sebelum packing
                </button>
                {!locked && !packing && (
                  <>
                    <label>
                      Nama tahap
                      <input
                        value={stage.name}
                        maxLength={150}
                        onChange={(e) => patch({ name: e.target.value })}
                      />
                    </label>
                    <label>
                      Satuan hasil
                      <input
                        className="w-24"
                        value={stage.unit}
                        maxLength={50}
                        onChange={(e) => patch({ unit: e.target.value })}
                      />
                    </label>
                    <button onClick={() => insert(index)}>+ Sisipkan sebelumnya</button>
                    <button onClick={remove}>Hapus tahap</button>
                  </>
                )}
              </div>
            </details>
          )}
          <section className={css.finish}>
            <h2>Metode HPP Final · {stage.name}</h2>
            <div className={css.bar}>
              {locked ? (
                <b>{stage.manual ? 'Manual' : 'Otomatis'}</b>
              ) : (
                <>
                  <button
                    aria-pressed={!stage.manual}
                    className={!stage.manual ? css.primary : ''}
                    onClick={() => patch({ manual: undefined })}
                  >
                    Otomatis
                  </button>
                  <button
                    aria-pressed={!!stage.manual}
                    className={stage.manual ? css.primary : ''}
                    onClick={() => {
                      if (!stage.manual)
                        patch({
                          manual: {
                            net: summary.dailyNet,
                            rate: 0,
                            used: prev?.used || prev?.net || 0,
                          },
                        });
                    }}
                  >
                    Manual
                  </button>
                </>
              )}
              {stage.manual &&
                (['net', 'rate', 'used'] as const).map((field) => {
                  if (field === 'used' && !prev) return null;
                  const label =
                    field === 'net'
                      ? 'Hasil bersih (' + stage.unit + ')'
                      : field === 'rate'
                        ? 'HPP manual (Rp / ' + stage.unit + ')'
                        : prev.name + ' dipakai (' + prev.unit + ')';
                  const values = stage.manual!;
                  return (
                    <label key={field}>
                      {label}
                      <Quantity
                        label={label}
                        locked={locked}
                        value={values[field]}
                        onChange={(value) => patch({ manual: { ...values, [field]: value } })}
                      />
                    </label>
                  );
                })}
            </div>
            {stage.manual ? (
              <>
                <p>
                  HPP manual mencakup seluruh biaya sampai tahap ini. Catatan harian hanya menjadi
                  pembanding.
                  {prev
                    ? ' Periksa jumlah yang dipakai untuk menghitung sisa tahap sebelumnya.'
                    : ''}
                </p>
                {summary.dailyNet > 0 && (
                  <div className={css.summaryLine}>
                    <span>
                      Otomatis / {stage.unit} <b>{money(summary.dailyRate)}</b>
                    </span>
                    <span>
                      Selisih / {stage.unit}{' '}
                      <b>{summary.rate > 0 ? money(summary.rate - summary.dailyRate) : '—'}</b>
                    </span>
                  </div>
                )}
              </>
            ) : (
              <p>HPP dihitung dari biaya dan hasil bersih seluruh catatan harian.</p>
            )}
          </section>
          {prev && (
            <div className={css.summaryLine}>
              <b>Dari {prev.name}</b>
              <span>
                Tersedia {fmt(prev.net)} {prev.unit}
              </span>
              <span>
                Dipakai {fmt(prev.used)} {prev.unit}
              </span>
              <span>
                Sisa {fmt(prev.left)} {prev.unit}
              </span>
              <span>
                Biaya masuk · {fmt(prev.used)} {prev.unit} × {money(prev.rate)} ={' '}
                <b>{money(prev.used * prev.rate)}</b>
              </span>
            </div>
          )}
          {prev && prev.left < 0 && (
            <div className={css.warning}>
              Pemakaian melebihi hasil bersih sebanyak {fmt(-prev.left)} {prev.unit}.
            </div>
          )}
          <div className={css.stats}>
            {[
              ['Total biaya', money(summary.cost)],
              ['Hari produksi', new Set(stage.days.map((d) => d.date)).size],

              ['Hasil bersih', fmt(summary.net) + ' ' + stage.unit],
              ['HPP / ' + stage.unit, summary.net > 0 ? money(summary.rate) : '—'],
              ...(packing && summary.net > 0
                ? [['HPP / karton', money(summary.rate * flow.cartonSize)]]
                : []),
            ].map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <div className={css.bar}>
            <h2>
              HPP Harian · {stage.name}
              {stage.manual ? ' (opsional)' : ''}
            </h2>
            {!locked && (
              <button className={css.primary} onClick={() => editEntry(stage.days.length)}>
                + Tambah HPP Harian
              </button>
            )}
          </div>
          {!stage.days.length ? (
            <p>
              {stage.manual
                ? 'Tahap manual dapat disimpan tanpa laporan harian.'
                : 'Belum ada catatan harian. Tambahkan tanggal, keterangan, hasil dan biaya.'}
            </p>
          ) : (
            <div className="overflow-auto">
              <table>
                <thead>
                  <tr>
                    {[
                      'Tanggal',
                      'Keterangan',
                      'Hasil bersih (' + stage.unit + ')',
                      'Total biaya',
                      'HPP / ' + stage.unit,
                      '',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {summary.days.map((d, i) => (
                    <Fragment key={i}>
                      <tr className={detail === i ? 'bg-blue-50' : ''}>
                        <td>{d.date}</td>
                        <td>{d.activity}</td>
                        <td>{fmt(d.net)}</td>
                        <td>{money(d.cost)}</td>
                        <td>{d.net > 0 ? money(d.rate) : '—'}</td>
                        <td>
                          <button
                            aria-expanded={detail === i}
                            onClick={() => showDetail(i === detail ? null : i)}
                          >
                            {detail === i ? 'Tutup' : 'Detail'}
                          </button>{' '}
                          {!locked && <button onClick={() => editEntry(i)}>Ubah</button>}
                          {!locked && (
                            <button
                              onClick={() => {
                                if (confirm('Hapus laporan ' + d.date + ' beserta biayanya?')) {
                                  patch({
                                    days: stage.days.filter((_, j) => i !== j),
                                  });
                                  showDetail(null);
                                }
                              }}
                            >
                              Hapus hari
                            </button>
                          )}
                        </td>
                      </tr>
                      {detail === i && (
                        <tr>
                          <td colSpan={6} className="bg-slate-50">
                            <p>
                              Bruto {fmt(d.output)} {stage.unit} · Susut {fmt(d.loss)} {stage.unit}{' '}
                              · {d.note}
                            </p>
                            <table>
                              <thead>
                                <tr>
                                  {['Komponen', 'Jumlah', 'Harga satuan', 'Subtotal'].map((h) => (
                                    <th key={h}>{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {prev && (
                                  <tr>
                                    <td>{prev.name}</td>
                                    <td>
                                      {fmt(d.used)} {prev.unit}
                                    </td>
                                    <td>{money(prev.rate)}</td>
                                    <td>{money(d.transfer)}</td>
                                  </tr>
                                )}
                                {d.costs.map((c, j) => (
                                  <tr key={j}>
                                    <td>{c.name}</td>
                                    <td>
                                      {fmt(c.qty)} {c.unit}
                                    </td>
                                    <td>{money(c.price)}</td>
                                    <td>{money(c.qty * c.price)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>Total harian</td>
                    <td>{fmt(summary.dailyNet)}</td>
                    <td>{money(summary.dailyCost)}</td>
                    <td>{money(summary.dailyRate)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <section className={css.finish}>
            <h2>HPP Final {stage.name}</h2>
            <strong>
              {summary.net > 0
                ? money(summary.rate) + ' / ' + stage.unit
                : 'Belum ada hasil bersih'}
            </strong>
            {stage.manual ? (
              <p>
                Manual · {fmt(summary.net)} {stage.unit} × {money(summary.rate)} ={' '}
                {money(summary.cost)}
              </p>
            ) : (
              <p>
                {money(summary.cost)} ÷ {fmt(summary.net)} {stage.unit} bersih · Bruto{' '}
                {fmt(summary.output)} · Susut {fmt(summary.loss)} {stage.unit}
              </p>
            )}
            {!packing && (
              <div className={css.summaryLine}>
                <span>
                  Dipakai {stages[index + 1].name}{' '}
                  <b>
                    {fmt(summary.used)} {stage.unit} · {money(summary.used * summary.rate)}
                  </b>
                </span>
                <span>
                  Sisa{' '}
                  <b>
                    {fmt(summary.left)} {stage.unit} · {money(summary.balance)}
                  </b>
                </span>
              </div>
            )}
            <div>
              <button onClick={() => open(index + 1)}>
                Lanjut ke {stages[index + 1]?.name ?? 'HPP Final Produk'} →
              </button>
            </div>
          </section>
          {day && result && (
            <dialog
              ref={(el) => {
                if (el && !el.open) el.showModal();
              }}
              aria-label="HPP Harian"
              className={css.drawer}
              onCancel={(e) => {
                e.preventDefault();
                if (!busy) close();
              }}
            >
              <fieldset disabled={busy}>
                <header className={css.bar}>
                  <h2>HPP Harian · {stage.name}</h2>
                  <button className="ml-auto" onClick={close}>
                    Batal
                  </button>
                </header>
                <h3>Informasi produksi</h3>
                <div className={css.bar}>
                  <label>
                    Tanggal
                    <input
                      type="date"
                      disabled={locked}
                      value={day.date}
                      onChange={(e) => {
                        const date = e.target.value;
                        if (date)
                          editDay({
                            date,
                            costs: day.costs.map((c) => ({
                              ...c,
                              date,
                              source: c.source === 'Manual' ? 'Manual' : 'Periksa tanggal',
                            })),
                          });
                      }}
                    />
                  </label>
                  <label>
                    Keterangan
                    <input
                      disabled={locked}
                      value={day.activity}
                      maxLength={191}
                      onChange={(e) => editDay({ activity: e.target.value })}
                    />
                  </label>
                  <label>
                    Hasil bruto ({stage.unit})
                    <Quantity
                      label="Hasil bruto"
                      locked={locked}
                      value={day.output}
                      onChange={(output) => editDay({ output })}
                    />
                  </label>
                  <label>
                    Susut normal ({stage.unit})
                    <Quantity
                      label="Susut normal"
                      locked={locked}
                      value={day.loss}
                      onChange={(loss) => editDay({ loss })}
                    />
                  </label>
                  {prev && (
                    <label>
                      {prev.name} dipakai ({prev.unit})
                      <Quantity
                        label="Dipakai dari tahap sebelumnya"
                        locked={locked}
                        value={day.used}
                        onChange={(used) => editDay({ used })}
                      />
                    </label>
                  )}
                </div>
                {day.note && <p>{day.note}</p>}
                {prev && (
                  <div className={css.summaryLine}>
                    Biaya dari {prev.name} · {fmt(day.used)} {prev.unit} × {money(prev.rate)} ={' '}
                    <b>{money(result.transfer)}</b>. Jangan masukkan lagi sebagai bahan.
                  </div>
                )}
                <h3>Rincian biaya</h3>
                {!locked && (
                  <div className={css.bar}>
                    <button onClick={() => addCost('-1')}>+ Biaya manual</button>
                    <select
                      value=""
                      aria-label="Tambah dari master"
                      onChange={(e) => addCost(e.target.value)}
                    >
                      <option value="" disabled>
                        Tambah dari master
                      </option>
                      {options.map((m, i) => (
                        <option key={i} value={i}>
                          {m.name} · {m.unit}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {Object.entries(groups).map(([key, label]) => {
                  const entries = day.costs.filter((c) => chargeGroup(c) === key);
                  if (!entries.length) return null;
                  return (
                    <section key={key}>
                      <h3 className="mb-2">
                        {label} · {money(entries.reduce((sum, c) => sum + c.price * c.qty, 0))}
                      </h3>
                      {charges(day.costs, key)}
                    </section>
                  );
                })}
                <footer className={css.bar}>
                  <div>
                    Hasil bersih {fmt(result.net)} {stage.unit} · Biaya {money(result.cost)} ·{' '}
                    <b>
                      HPP {money(result.rate)}/{stage.unit}
                    </b>
                    <p>Setelah diterapkan, klik Simpan draft di halaman produk.</p>
                  </div>
                  <button
                    className={css.primary}
                    onClick={() => {
                      change(flow);
                      showDetail(entry);
                      close();
                    }}
                  >
                    Terapkan
                  </button>
                </footer>
              </fieldset>
            </dialog>
          )}
        </>
      )}
    </>
  );
}
