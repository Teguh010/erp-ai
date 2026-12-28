import { Button, Input } from '@/components/ui';
import { automaticGross, Carton, volume } from '@/lib/cartons';
import { formatCurrency } from '@/lib/utils';

const fields = [
  ['grams', 'Berat / pack (g)'],
  ['packs', 'Pack / karton'],
  ['price', 'Harga / pack (Rp)'],
  ['width', 'Lebar (cm)'],
  ['length', 'Panjang (cm)'],
  ['height', 'Tinggi (cm)'],
] as const;

export default function CartonEditor({
  rows,
  change,
}: {
  rows: Carton[];
  change: (rows: Carton[]) => void;
}) {
  function edit(index: number, patch: Partial<Carton>) {
    change(rows.map((row, i) => {
      if (i !== index) return row;
      const next = { ...row, ...patch };
      return { ...next, grossKg: automaticGross(next) };
    }));
  }

  return (
    <section className="space-y-3 rounded-lg border border-gray-200 p-3">
      <strong>Kemasan proforma</strong>
      <p className="text-sm text-gray-600">
        Tambahkan satu baris per varian. Harga per pack terpisah dari harga per satuan stok.
      </p>
      {rows.map((row, i) => (
        <fieldset key={i} className="grid grid-cols-3 gap-2 border-t pt-3">
          <div className="col-span-2">
            <Input
              label="Sales Code (opsional)"
              maxLength={60}
              value={row.code ?? ''}
              onChange={(e) => edit(i, { code: e.target.value })}
            />
          </div>
          <Button type="button" variant="ghost" onClick={() => change(rows.filter((_, j) => i !== j))}>
            Hapus
          </Button>
          {fields.map(([key, label]) => (
            <Input
              key={key}
              label={label}
              type="number"
              min={key === 'price' ? 0 : key === 'packs' ? 1 : 0.001}
              step={key === 'price' || key === 'packs' ? 1 : 0.001}
              required
              value={Number.isFinite(row[key]) ? row[key] : ''}
              onChange={(e) => edit(i, { [key]: e.target.valueAsNumber })}
            />
          ))}
          <div className="col-span-3">
            <Input
              label="Berat kemasan / karton (kg)"
              type="number"
              step="any"
              min={0}
              max={1000000}
              value={row.packagingKg ?? ''}
              onChange={(e) => edit(i, { packagingKg: e.target.value ? e.target.valueAsNumber : undefined })}
            />
            <p className="mt-1 text-xs text-gray-600">
              Isi berat kardus dan seluruh pembungkus tanpa produk agar PO menghitung berat kotor otomatis.
            </p>
          </div>
          {fields.every(([k]) => Number.isFinite(row[k])) && (
            <p className="col-span-3 text-sm text-blue-800">
              Per karton · {formatCurrency(row.packs * row.price)} ·{' '}
              {volume(row, 1).toLocaleString('id-ID', { maximumFractionDigits: 9 })} m³
              {row.grossKg != null && <> · Berat kotor {row.grossKg.toLocaleString('id-ID', { maximumFractionDigits: 9 })} kg</>}
            </p>
          )}
        </fieldset>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          change([
            ...rows,
            {
              code: '',
              grams: NaN,
              packs: NaN,
              price: NaN,
              width: NaN,
              length: NaN,
              height: NaN,
            },
          ])
        }
      >
        + Tambah kemasan
      </Button>
    </section>
  );
}
