'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/utils';
import {
  Card,
  CardHeader,
  CardContent,
  Input,
  Select,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Badge,
} from '@/components/ui';

export default function DailyHppPage() {
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [showDemo, setShowDemo] = useState(true);
  const [productId, setProductId] = useState('');

  const { data: productsData } = useQuery({
    queryKey: ['products', 'finished'],
    queryFn: () => api.getProducts({ finishedGoodsOnly: true, limit: 500 }),
  });

  const products = Array.isArray(productsData?.data)
    ? productsData.data
    : productsData?.data?.data ?? [];

  const { data: reportData, isLoading } = useQuery({
    queryKey: ['dailyHpp', filterFrom, filterTo, productId],
    queryFn: () =>
      api.getDailyHpp({
        from: filterFrom || undefined,
        to: filterTo || undefined,
        productId: productId || undefined,
      }),
  });

  const report = Array.isArray(reportData?.data)
    ? reportData.data
    : reportData?.data?.data ?? [];

  const rows = showDemo ? report : report.filter((row: { demo?: boolean }) => !row.demo);
  const hasDemo = report.some((row: { demo?: boolean }) => row.demo);
  const options = new Map<string,string>(products.map((p: {id:string; name:string}) => [p.id,p.name]));
  for (const row of report) options.set(row.productId, row.productName);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">HPP harian & relevansi harga</h1>
        <p className="text-gray-500">
          Berdasarkan produksi selesai (HPP aktual) dibanding harga jual master.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-end gap-4">
            <DateFilterField
              label="Dari"
              value={filterFrom}
              onChange={setFilterFrom}
            />
            <DateFilterField label="Sampai" value={filterTo} onChange={setFilterTo} />
            <div className="min-w-[200px]">
              <Select
                label="Produk"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                options={[
                  { value: '', label: 'Semua produk' },
                  ...Array.from(options, ([value,label]) => ({ value, label })),
                ]}
              />
            </div>
          </div>
          {hasDemo && <label className="mt-3 flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={showDemo} onChange={e => setShowDemo(e.target.checked)} />
            Tampilkan DEMO · Biaya simulasi dihitung terpisah dari produksi aktual.
          </label>}
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center h-32 items-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal selesai</TableHead>
                  <TableHead>Produk</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">HPP harian</TableHead>
                  <TableHead className="text-right">Harga jual</TableHead>
                  <TableHead className="text-right">Selisih</TableHead>
                  <TableHead>Status harga</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row: any) => (
                  <TableRow key={`${row.date}-${row.productId}-${row.demo}`}>
                    <TableCell>{formatDate(row.date)}</TableCell>
                    <TableCell className="font-medium">{row.productName} {row.demo && <Badge variant="info">DEMO</Badge>}</TableCell>
                    <TableCell className="text-right">{row.totalQty}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(row.hppHarian ?? 0)}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.salePriceMissing ? (
                        <span className="text-amber-600 text-sm">Belum diisi</span>
                      ) : (
                        formatCurrency(row.salePrice)
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.selisih != null ? formatCurrency(row.selisih) : '—'}
                    </TableCell>
                    <TableCell>
                      {row.salePriceMissing ? (
                        <Badge variant="warning">Harga jual kosong</Badge>
                      ) : row.relevan ? (
                        <Badge variant="success">Relevan</Badge>
                      ) : (
                        <Badge variant="danger">Di bawah HPP</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-gray-500 py-8">
                      Tidak ada produksi selesai pada rentang ini.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DateFilterField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <span className="block text-sm text-gray-600 mb-1">{label}</span>
      <Input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-40"
      />
    </div>
  );
}