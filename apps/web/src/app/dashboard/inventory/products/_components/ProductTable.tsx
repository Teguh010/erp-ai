import { useState } from 'react';
import { Edit, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui';
import type { Carton } from '@/lib/cartons';
import { formatCurrency } from '@/lib/utils';

type Product = {
  id: string;
  name: string;
  unit?: { name: string };
  salePrice?: number | null;
  cartons?: Carton[] | null;
};

type Props = {
  products: Product[];
  edit: (product: Product) => void;
  remove: (id: string) => void;
  showHpp: (id: string) => void;
};

const columns = [
  ['Net Weight', '/ Pack (g)'],
  ['Content', '/ Carton (Pack)'],
  ['Price / Pack', '(IDR)'],
  ['Price / Carton', '(IDR)'],
];

const number = new Intl.NumberFormat('id-ID');

export default function ProductTable({ products, edit, remove, showHpp }: Props) {
  if (!products.length) {
    return <p className="py-8 text-center text-sm text-gray-500">Tidak ada data</p>;
  }

  return (
    <div className="@container overflow-x-auto rounded-b-xl">
      <table className="block w-full text-sm tabular-nums @[860px]:table">
        <thead className="hidden bg-gray-50 text-left text-xs text-gray-600 @[860px]:table-header-group [&_th]:px-2 [&_th]:py-3 [&_th]:font-semibold">
          <tr>
            <th className="!pl-4">Nama</th>
            <th>Satuan</th>
            <th className="text-right">Harga</th>
            {columns.map(([label, unit]) => (
              <th key={label} className="text-right">
                {label}
                <span className="block whitespace-nowrap font-normal text-gray-500">{unit}</span>
              </th>
            ))}
            <th className="text-center">Aksi</th>
          </tr>
        </thead>
        <tbody className="block divide-y divide-gray-200 @[860px]:table-row-group">
          {products.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              edit={edit}
              remove={remove}
              showHpp={showHpp}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductRow({ product, edit, remove, showHpp }: Omit<Props, 'products'> & { product: Product }) {
  const variants = product.cartons ?? [];
  const [selected, setSelected] = useState(0);
  const index = selected < variants.length ? selected : 0;
  const carton = variants[index];

  return (
    <tr className="grid grid-cols-2 items-center gap-3 p-4 hover:bg-blue-50/30 @[860px]:table-row @[860px]:[&_td]:px-2 @[860px]:[&_td]:py-3">
      <td className="col-span-2 min-w-0 font-semibold text-gray-900 [overflow-wrap:anywhere] @[860px]:min-w-28 @[860px]:max-w-52 @[860px]:!pl-4">
        {product.name}
      </td>
      <td>
        <span className="block text-xs text-gray-500 @[860px]:hidden">Satuan</span>
        {product.unit?.name || '—'}
      </td>
      <td className="whitespace-nowrap text-right">
        <span className="block text-xs text-gray-500 @[860px]:hidden">Harga</span>
        {product.salePrice == null ? '—' : formatCurrency(product.salePrice)}
      </td>
      <td className="@[860px]:text-right">
        <span className="block text-xs text-gray-500 @[860px]:hidden">{columns[0].join(' ')}</span>
        {variants.length > 1 ? (
          <select
            aria-label={`Pilih kemasan ${product.name}`}
            className="max-w-full cursor-pointer rounded-md border border-gray-200 bg-white px-2 py-1 text-right tabular-nums focus:border-blue-500"
            value={index}
            onChange={(event) => setSelected(Number(event.target.value))}
          >
            {variants.map((variant, i) => (
              <option key={i} value={i}>
                {number.format(variant.grams)} g × {variant.packs} pack
              </option>
            ))}
          </select>
        ) : carton ? (
          number.format(carton.grams)
        ) : (
          '—'
        )}
      </td>
      {[carton?.packs, carton?.price, carton ? carton.price * carton.packs : null].map((value, i) => (
        <td key={i} className={i !== 1 ? 'text-right' : '@[860px]:text-right'}>
          <span className="block text-xs text-gray-500 @[860px]:hidden">{columns[i + 1].join(' ')}</span>
          {value == null ? '—' : number.format(value)}
        </td>
      ))}
      <td className="col-span-2">
        <div className="flex items-center justify-end gap-1 @[860px]:justify-center">
          <Button
            variant="outline"
            size="sm"
            className="px-2 text-xs"
            onClick={() => showHpp(product.id)}
          >
            HPP
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="p-2"
            aria-label={`Ubah ${product.name}`}
            onClick={() => edit(product)}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="p-2"
            aria-label={`Hapus ${product.name}`}
            onClick={() => remove(product.id)}
          >
            <Trash2 className="h-4 w-4 text-red-500" />
          </Button>
        </div>
      </td>
    </tr>
  );
}
