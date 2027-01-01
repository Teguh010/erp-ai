import { useState } from 'react';
import { PieChart, Pie, Cell, Tooltip } from 'recharts';
import { fmt, groups } from '@/lib/costs';
import { calculate, type Flow } from '@/lib/stage-cost';
import css from './style.module.css';

const money = (n: number) => 'Rp ' + fmt(n);
const palette = ['#2563eb', '#0d9488', '#d97706', '#9333ea', '#dc5267', '#475569', '#0891b2'];
export function composition({ stages, fees }: ReturnType<typeof calculate>) {
  const totals = new Map<string, number>();
  function add(name: string, value: number) {
    totals.set(name, (totals.get(name) ?? 0) + value);
  }
  // Only the fraction consumed downstream reaches finished packs.
  let share = 1;
  for (let i = stages.length - 1; i >= 0; i--) {
    const stage = stages[i];
    if (stage.manual) {
      add(stage.name + ' (manual)', share * stage.cost);
      break;
    }
    for (const day of stage.days)
      for (const c of day.costs)
        add(groups[c.group as keyof typeof groups] ?? groups.other, share * c.qty * c.price);
    const prior = stages[i - 1];
    if (prior) share *= prior.net > 0 ? prior.used / prior.net : 0;
  }
  for (const fee of fees) add(fee.name, fee.qty * fee.price);
  return Array.from(totals, ([name, value]) => ({ name, value }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value);
}
export default function Insights({
  flow,
  invoice,
  issue,
}: {
  flow: Flow;
  invoice: number;
  issue: string;
}) {
  const [active, highlight] = useState<number | null>(null);
  const result = calculate(flow);
  const { total, packs, perPack, perCarton } = result;
  const rows = composition(result);
  const profit = invoice - total;
  return (
    <>
      <div className={css.stats}>
        {['HPP / pack', 'HPP / karton', 'Hasil (karton)', 'Total biaya'].map((name, i) => (
          <div key={name}>
            <span>{name}</span>
            <strong>
              {packs > 0
                ? [money(perPack), money(perCarton), fmt(packs / flow.cartonSize), money(total)][i]
                : '—'}
            </strong>
          </div>
        ))}
      </div>
      {issue ? (
        <div className={css.warning}>Perhitungan sementara · {issue}</div>
      ) : (
        <div className={css.insights}>
          <section>
            <h2>Komposisi biaya{flow.manualPerPack != null ? ' otomatis' : ''}</h2>
            <div className={css.bar}>
              <PieChart width={186} height={186}>
                <Pie
                  data={rows}
                  dataKey="value"
                  innerRadius={53}
                  outerRadius={86}
                  paddingAngle={1}
                  isAnimationActive={false}
                  onMouseEnter={(_, i) => highlight(i)}
                  onMouseLeave={() => highlight(null)}
                >
                  {rows.map((r, i) => (
                    <Cell
                      key={r.name}
                      fill={palette[i % palette.length]}
                      opacity={active === null || active === i ? 1 : 0.35}
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => money(Number(v))} />
              </PieChart>
              <div className="grow">
                {rows.map((r, i) => (
                  <button
                    key={r.name}
                    className={css.legend}
                    onFocus={() => highlight(i)}
                    onBlur={() => highlight(null)}
                    onMouseEnter={() => highlight(i)}
                    onMouseLeave={() => highlight(null)}
                    aria-pressed={active === i}
                    onClick={() => highlight(i)}
                  >
                    <span style={{ background: palette[i % palette.length] }} />
                    {r.name}
                    <b className="ml-auto">
                      {active === i
                        ? money(r.value)
                        : fmt((r.value / result.automaticTotal) * 100) + '%'}
                    </b>
                  </button>
                ))}
              </div>
            </div>
            <p>
              Biaya tahap sebelumnya mengikuti jumlah yang dipakai. Pilih komponen untuk melihat
              nominal.
            </p>
          </section>
          <section>
            <h2>Analisis keuntungan</h2>
            <div className="overflow-auto">
              <table>
                <thead>
                  <tr>
                    <th>Komponen</th>
                    <th>Per pack</th>
                    <th>Per karton</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {['HPP', 'Invoice', 'Selisih'].map((name, i) => {
                    const amount = [total, invoice, profit][i];
                    return (
                      <tr key={name}>
                        <td>{name}</td>
                        <td>{money(amount / packs)}</td>
                        <td>{money((amount / packs) * flow.cartonSize)}</td>
                        <td>{money(amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className={css.summaryLine}>
              Margin terhadap invoice{' '}
              <b>{invoice > 0 ? fmt((profit / invoice) * 100) + '%' : '—'}</b>
            </div>
            <p>
              Nilai invoice dibagi rata atas {fmt(packs)} pack hasil produksi. Jika jumlah kirim
              berbeda, nilai per pack bisa berbeda dari harga jual.
            </p>
          </section>
        </div>
      )}
    </>
  );
}
