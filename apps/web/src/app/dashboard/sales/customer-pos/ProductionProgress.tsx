import type { Line } from '@/lib/customer-po';

const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
export default function ProductionProgress({ lines }: { lines: Pick<Line, 'ordered' | 'actual'>[] }) {
  // A surplus for one carton variant cannot fulfill another variant's order.
  let ordered = 0,
    filled = 0,
    surplus = 0;
  for (const line of lines) {
    ordered += line.ordered;
    filled += Math.min(line.ordered, line.actual);
    surplus += Math.max(0, line.actual - line.ordered);
  }
  if (!ordered) return <p>Belum ada target pesanan.</p>;
  const missing = ordered - filled;
  const progress = (100 * filled) / ordered;
  const label = missing && progress > 99.99 ? '>99,99' : number.format(progress);
  return (
    <div className="grid gap-2 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>Progres produksi</strong>
        <span>
          {number.format(filled)} dari {number.format(ordered)} karton ·{' '}
          <b className={missing ? 'text-slate-700' : 'text-emerald-700'}>{label}% terpenuhi</b>
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-label="Pemenuhan pesanan"
        aria-valuenow={filled}
        aria-valuemin={0}
        aria-valuemax={ordered}
      >
        <div className="h-full rounded-full bg-emerald-500" style={{ width: progress + '%' }} />
      </div>
      <div className="flex flex-wrap gap-2">
        {missing > 0 && (
          <span className="rounded-md bg-amber-50 px-3 py-1 text-amber-800">
            Kurang {number.format(missing)} karton
          </span>
        )}
        {surplus > 0 && (
          <span className="rounded-md bg-blue-50 px-3 py-1 text-blue-800">
            Surplus produksi +{number.format(surplus)} karton ({number.format((100 * surplus) / ordered)}
            % dari pesanan)
          </span>
        )}
      </div>
      {missing > 0 && surplus > 0 && (
        <p>Kelebihan pada satu produk atau kemasan tidak menutup kekurangan pada baris pesanan lain.</p>
      )}
    </div>
  );
}
