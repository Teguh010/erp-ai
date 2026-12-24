import type { ReactNode } from 'react';
import { fmt, kg, pct, sum, workers, type ReportLine } from '@/lib/work-reports';
import css from './sheet.module.css';

const day = (date: string) => date.split('-').reverse().join('/');
type Props = { line: ReportLine; number: string; packing: boolean; actions?: (i: number) => ReactNode };
export default function ReportSheet({ line, number, packing, actions }: Props) {
  const production = line.reports?.production;
  const bottles = production?.process === 'processing';
  const rows = production?.rows ?? [];
  const packs = line.reports?.packing ?? [];
  const total = sum(packs, (r) => r.cartons);
  const crumbs = sum(packs, (r) => r.crumbs);
  const headings = packing
    ? [
        'No',
        'PO',
        'Tanggal',
        'Tenaga',
        'Total tenaga',
        'Durasi (jam)',
        'Hasil karton',
        'Total (kg)',
        'Remukan (kg)',
        '%',
      ]
    : [
        'No',
        'Tanggal',
        'Aktivitas',
        ...(bottles ? ['Pekerja (L)', 'Pekerja (P)'] : ['Jumlah pekerja']),
        'Jam mulai',
        'Jam selesai',
        'Minyak (L)',
        bottles ? 'Bahan masuk (kg)' : 'Bahan keluar (kg)',
        'Bahan dipakai (kg)',
        bottles ? 'Hasil (botol)' : 'Hasil (kg)',
        'Rusak / susut (kg)',
        'Keterangan',
        'Kendala',
      ];
  const people = bottles ? 2 : 1;
  return (
    <section className={css.sheet}>
      <h2>
        Laporan {packing ? 'Packing' : 'Produksi'} · {line.description}
      </h2>
      <div className={css.meta}>
        <span>PO {number}</span>
        {packing ? (
          <>
            <span>
              {fmt(line.grams)} g × {line.packs} pack
            </span>
            <span>{fmt(kg(line))} kg per karton</span>
          </>
        ) : (
          <>
            <span>Penanggung jawab · {production?.supervisor}</span>
            <span>
              {bottles ? 'Pengolahan' : 'Penggorengan'} · Target {fmt(production?.target ?? 0)}{' '}
              {bottles ? 'botol' : 'kg'}
            </span>
          </>
        )}
      </div>
      <table>
        <thead>
          <tr>
            {headings.map((h) => (
              <th key={h}>{h}</th>
            ))}
            {actions && <th>Aksi</th>}
          </tr>
        </thead>
        {packing ? (
          <tbody>
            {packs.map((r, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{number}</td>
                <td>{day(r.date)}</td>
                <td className={css.left}>
                  TP {r.tp} · PRS {r.prs}
                  <br />
                  TC {r.tc} · TK {r.tk}
                </td>
                <td>{workers(r)}</td>
                <td>{fmt(r.hours)}</td>
                <td>{fmt(r.cartons)}</td>
                <td>{fmt(kg(line) * r.cartons)}</td>
                <td>{fmt(r.crumbs)}</td>
                <td>{pct(r.crumbs, kg(line) * r.cartons)}</td>
                {actions && <td>{actions(i)}</td>}
              </tr>
            ))}
            <tr className={css.total}>
              <td colSpan={6}>Total</td>
              <td>{fmt(total)}</td>
              <td>{fmt(kg(line) * total)}</td>
              <td>{fmt(crumbs)}</td>
              <td>{pct(crumbs, kg(line) * total)}</td>
            </tr>
            <tr className={css.total}>
              <td colSpan={6}>Order qty</td>
              <td>{fmt(line.ordered)}</td>
            </tr>
            <tr className={css.total}>
              <td colSpan={6}>Selisih</td>
              <td>{fmt(total - line.ordered)}</td>
            </tr>
          </tbody>
        ) : (
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{day(r.date)}</td>
                <td>{r.activity}</td>
                {bottles ? (
                  <>
                    <td>{r.male}</td>
                    <td>{r.female}</td>
                  </>
                ) : (
                  <td>{r.male + r.female}</td>
                )}
                <td>{r.start}</td>
                <td>{r.end}</td>
                <td>{fmt(r.oil)}</td>
                {(['received', 'used'] as const).map((k) => (
                  <td key={k} className={bottles ? css.left : ''}>
                    {r.materials.map((m, j) => (
                      <div key={j}>
                        {bottles ? m.name + ' · ' : ''}
                        {fmt(m[k])}
                      </div>
                    ))}
                  </td>
                ))}
                <td>{fmt(r.output)}</td>
                <td>{fmt(r.waste)}</td>
                <td>{r.notes}</td>
                <td>{r.issues}</td>
                {actions && <td>{actions(i)}</td>}
              </tr>
            ))}
            <tr className={css.total}>
              <td colSpan={3}>Total</td>
              {people === 2 ? (
                <>
                  <td>{sum(rows, (r) => r.male)}</td>
                  <td>{sum(rows, (r) => r.female)}</td>
                </>
              ) : (
                <td>{sum(rows, (r) => r.male + r.female)}</td>
              )}
              <td colSpan={2}></td>
              <td>{fmt(sum(rows, (r) => r.oil))}</td>
              <td>{fmt(sum(rows, (r) => sum(r.materials, (m) => m.received)))}</td>
              <td>{fmt(sum(rows, (r) => sum(r.materials, (m) => m.used)))}</td>
              <td>{fmt(sum(rows, (r) => r.output))}</td>
              <td>{fmt(sum(rows, (r) => r.waste))}</td>
              <td colSpan={2}></td>
            </tr>
          </tbody>
        )}
      </table>
    </section>
  );
}
