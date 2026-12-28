'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { fmt, groups, type Master } from '@/lib/costs';
import { calculate, feeIndex, type Charge, type Day, type Flow, type Stage } from '@/lib/stage-cost';
import css from './style.module.css';

type Props = {
  flow: Flow;
  date: string;
  master?: Master;
  locked: boolean;
  change: (value: Flow) => void;
  run: (f: () => Promise<void>) => void;
};
const money = (value: number) => 'Rp' + fmt(value);
const blank = (date: string, activity: string): Day => ({
  date,
  activity,
  output: 0,
  loss: 0,
  used: 0,
  costs: [],
});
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
export default function StageEditor({ flow, date, master, locked, change, run }: Props) {
  const [selected, select] = useState(0);
  const [final, review] = useState(false);
  const [entry, expand] = useState<number | null>(null);
  const { stages, fees, packs, total, perPack, perCarton } = calculate(flow);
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
    review(false);
    expand(null);
  }
  function patch(fields: Partial<Stage>) {
    change({ ...flow, stages: flow.stages.map((s, i) => (i === index ? { ...s, ...fields } : s)) });
  }
  function editDay(fields: Partial<Day>) {
    patch({ days: stage.days.map((d, i) => (i === entry ? { ...d, ...fields } : d)) });
  }
  function updateCharge(i: number, fields: Partial<Charge>) {
    if (product) change({ ...flow, fees: flow.fees.map((c, j) => (j === i ? { ...c, ...fields } : c)) });
    else if (day) editDay({ costs: day.costs.map((c, j) => (j === i ? { ...c, ...fields } : c)) });
  }
  function insert(at: number) {
    const name = prompt('Nama tahap produksi, misalnya Kerupuk Mentah');
    if (!name?.trim()) return;
    if (
      flow.stages[at].days.some((d) => d.used) &&
      !confirm('Hubungan tahap berubah. Isi ulang jumlah pemakaian pada ' + flow.stages[at].name + '?')
    )
      return;
    const next = flow.stages.slice();
    next[at] = { ...next[at], days: next[at].days.map((d) => ({ ...d, used: 0 })) };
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
    next[index] = { ...next[index], days: next[index].days.map((d) => ({ ...d, used: 0 })) };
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
  function charges(rows: Charge[]) {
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
              const rate = master?.rates.find(
                (r) => r.active && feeIndex(r.name) === i && ['carton', 'pack'].includes(r.basis),
              );
              const check = c.source.startsWith('Periksa');
              return (
                <tr key={i} className={check || !c.price || !c.qty ? css.warning : ''}>
                  <td>
                    {product || locked ? (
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
                              updateCharge(i, { date: e.target.value, source: 'Periksa tanggal' });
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
                          updateCharge(i, { unit: e.target.value, source: 'Periksa satuan' })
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
                      (product ? (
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
                            Ambil tarif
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
      <nav className={css.bar} aria-label="Tahap produksi">
        {stages.map((s, i) => (
          <button
            key={i}
            aria-pressed={i === index}
            className={i === index ? css.primary : ''}
            onClick={() => open(i)}
          >
            {i + 1}. {s.name || 'Tahap baru'}
          </button>
        ))}
        <button
          aria-pressed={product}
          className={product ? css.primary : ''}
          onClick={() => open(stages.length)}
        >
          HPP Final Produk
        </button>
        {!locked && (
          <button onClick={() => insert(stages.length - 1)}>+ Tambah tahap sebelum packing</button>
        )}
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
          <p>
            Biaya akhir dihitung sekali dari hasil packing bersih. Periksa tanggal dan tarif sebelum
            finalisasi.
          </p>
          {charges(fees)}
          <div className={css.stats}>
            {[
              ['Total biaya', total],
              ['HPP / pack', perPack],
              ['HPP / karton', perCarton],
            ].map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{money(Number(n))}</strong>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className={css.bar}>
            <button className={!final ? css.primary : ''} onClick={() => review(false)}>
              HPP Harian
            </button>
            <button className={final ? css.primary : ''} onClick={() => review(true)}>
              HPP Final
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
          {prev && (
            <div className={css.summaryLine}>
              {prev.name} · {money(prev.rate)}/{prev.unit} · Dipakai {fmt(prev.used)} dari{' '}
              {fmt(prev.net)} {prev.unit}
            </div>
          )}
          {prev && prev.left < 0 && (
            <div className={css.warning}>
              Pemakaian melebihi hasil bersih sebanyak {fmt(-prev.left)} {prev.unit}.
            </div>
          )}
          {final ? (
            <>
              <h2>HPP Final {stage.name}</h2>
              <div className={css.stats}>
                {[
                  ['Total biaya', money(summary.cost)],
                  ['Hasil bruto', fmt(summary.output) + ' ' + stage.unit],
                  ['Susut normal', fmt(summary.loss) + ' ' + stage.unit],
                  ['Hasil bersih', fmt(summary.net) + ' ' + stage.unit],
                  ['HPP / ' + stage.unit, money(summary.rate)],
                  ...(packing ? [['HPP / karton', money(summary.rate * flow.cartonSize)]] : []),
                ].map(([label, n]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{n}</strong>
                  </div>
                ))}
              </div>
              <p>
                HPP per satuan = total biaya seluruh hari ÷ total hasil bersih. Susut normal dibebankan
                ke hasil bersih.
              </p>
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
            </>
          ) : (
            <>
              <div className={css.bar}>
                <h2>HPP Harian · {stage.name}</h2>
                {!locked && (
                  <button
                    onClick={() => {
                      patch({
                        days: [...stage.days, blank(stage.days.at(-1)?.date || date, stage.name)],
                      });
                      expand(stage.days.length);
                    }}
                  >
                    + Tambah HPP Harian
                  </button>
                )}
              </div>
              {!stage.days.length ? (
                <p>Belum ada catatan harian. Tambahkan tanggal, keterangan, hasil dan biaya.</p>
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
                        <tr key={i} className={entry === i ? 'bg-blue-50' : ''}>
                          <td>{d.date}</td>
                          <td>{d.activity}</td>
                          <td>{fmt(d.net)}</td>
                          <td>{money(d.cost)}</td>
                          <td>{d.net > 0 ? money(d.rate) : '—'}</td>
                          <td>
                            <button onClick={() => expand(i === entry ? null : i)}>
                              {entry === i ? 'Tutup' : 'Detail'}
                            </button>{' '}
                            {!locked && (
                              <button
                                onClick={() => {
                                  if (confirm('Hapus laporan ' + d.date + ' beserta biayanya?')) {
                                    patch({ days: stage.days.filter((_, j) => i !== j) });
                                    expand(null);
                                  }
                                }}
                              >
                                Hapus hari
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={2}>Total</td>
                        <td>{fmt(summary.net)}</td>
                        <td>{money(summary.cost)}</td>
                        <td>{money(summary.rate)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
              {day && result && (
                <section className={css.section}>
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
                  {!!day.costs.length && charges(day.costs)}
                  <div className={css.summaryLine}>
                    Hasil bersih {fmt(result.net)} {stage.unit} · Biaya {money(result.cost)} · HPP{' '}
                    {money(result.rate)}/{stage.unit}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
