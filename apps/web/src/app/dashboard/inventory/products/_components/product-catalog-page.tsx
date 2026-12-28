'use client';

import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import History from '@/app/dashboard/production/costs/History';
import ProductTable from './ProductTable';
import CartonEditor from './CartonEditor';
import { withPackaging, type Carton } from '@/lib/cartons';
import { getApiErrorMessage, formatCurrency } from '@/lib/utils';
import {
  Badge,
  Card,
  CardHeader,
  CardContent,
  Button,
  Input,
  Select,
  Modal,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui';
import { Plus, Search, Edit, Trash2 } from 'lucide-react';

const FINISHED_CATEGORY_NAME = 'Barang Jadi';
const materialTabs = [
  { label: 'Bahan', category: 'Bahan Baku' },
  { label: 'Kemasan', category: 'Kemasan' },
] as const;

export type ProductCatalogVariant = 'finished' | 'materials';

async function loadMaterialStock() {
  const totals = new Map<string, number>();
  for (let page = 1; ; page++) {
    const response = await api.getStock({ procurementItemsOnly: true, limit: 500, page });
    const result = response.data;
    const rows = Array.isArray(result) ? result : result.data;
    for (const row of rows) {
      if (row.warehouse?.deletedAt) continue;
      totals.set(row.productId, (totals.get(row.productId) ?? 0) + row.quantity);
    }
    if (page >= (result.meta?.totalPages ?? response.meta?.totalPages ?? 1)) return totals;
  }
}

function StockCells({ quantity }: { quantity?: number }) {
  return (
    <>
      <TableCell className="text-right font-semibold tabular-nums">
        {quantity == null ? '—' : quantity.toLocaleString('id-ID')}
      </TableCell>
      <TableCell className="text-center">
        {quantity == null ? '—' : (
          <Badge variant={quantity > 0 ? 'success' : 'warning'}>
            {quantity > 0 ? 'Ada stok' : 'Kosong'}
          </Badge>
        )}
      </TableCell>
    </>
  );
}

export function ProductCatalogPage({ variant }: { variant: ProductCatalogVariant }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<(typeof materialTabs)[number]>(materialTabs[0]);
  const [search, setSearch] = useState('');
  const [priceNote,setPriceNote] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [processType, setProcessType] = useState('');
  const [cartons, setCartons] = useState<Carton[]>([]);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: '',
    categoryId: '',
    unitId: '',
    price: '',
  });
  const [hppProductId, setHppProductId] = useState<string | null>(null);

  const listParams = useMemo(
    () => ({
      limit: 500,
      search: search.trim() ? search.trim() : undefined,
      ...(variant === 'finished'
        ? { finishedGoodsOnly: true as const }
        : { procurementItemsOnly: true as const }),
    }),
    [search, variant],
  );

  const { data: productsData, isLoading } = useQuery({
    queryKey: ['products', variant, listParams],
    queryFn: () => api.getProducts(listParams),
  });

  const stock = useQuery({
    queryKey: ['stock', 'materials', 'totals'],
    queryFn: loadMaterialStock,
    enabled: variant === 'materials',
    staleTime: 0,
  });

  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
  });

  const { data: unitsData } = useQuery({
    queryKey: ['units'],
    queryFn: () => api.getUnits(),
  });

  const items = Array.isArray(productsData?.data)
    ? productsData.data
    : productsData?.data?.data ?? [];
  const categories = categoriesData?.data || [];
  const units = unitsData?.data || [];

  const { data: hppData, isLoading: hppLoading, error: hppError } = useQuery({
    queryKey: ['productHpp', hppProductId],
    queryFn: () => api.getProductHpp(hppProductId!),
    enabled: !!hppProductId,
  });
  const hpp = hppData?.data?.data ?? hppData?.data ?? hppData;

  const isProduct = variant === 'finished';
  const categoryName = isProduct ? FINISHED_CATEGORY_NAME : tab.category;
  const category = categories.find((c: { name: string }) => c.name === categoryName);
  const products = isProduct ? items : items.filter((item: { category?: { name: string } }) => {
    const name = item.category?.name;
    // Existing installations may still use the former ingredient category.
    return name === categoryName || (name === 'Bahan Tambahan' && categoryName === 'Bahan Baku');
  });

  const title = isProduct ? 'Produk' : 'Bahan & kemasan';
  const subtitle = isProduct
    ? 'Harga per satuan stok dan rincian kemasan untuk invoice'
    : 'Harga dan jumlah stok bahan serta kemasan';
  const itemLabel = isProduct ? 'produk' : tab.label.toLowerCase();
  const addLabel = 'Tambah ' + itemLabel;

  const createMutation = useMutation({
    mutationFn: (data: any) => api.createProduct(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      closeModal();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => api.updateProduct(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      closeModal();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteProduct(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const openModal = (product?: any) => {
    setProcessType(product?.productionProcess ?? '');
    setCartons((product?.cartons ?? []).map(withPackaging));
    createMutation.reset();
    updateMutation.reset();
    if (product) {
      setEditingProduct(product);
      setFormData({
        name: product.name,
        categoryId: product.categoryId,
        unitId: product.unitId || '',
        price: String((isProduct ? product.salePrice : product.purchasePrice) ?? 0),
      });
    } else {
      setEditingProduct(null);
      setFormData({
        name: '',
        categoryId: category?.id || '',
        unitId: units[0]?.id || '',
        price: '',
      });
    }
    setPriceNote('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingProduct(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { price, ...fields } = formData;
    const data = isProduct
      ? {
          ...fields,
          cartons,
          productionProcess: processType || null,
          purchasePrice: editingProduct ? undefined : 0,
          salePrice: price === '' ? undefined : Number(price),
        }
      : { ...fields, priceNote, purchasePrice: Number(price) };

    if (editingProduct) {
      updateMutation.mutate({ id: editingProduct.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
          <p className="text-gray-500">{subtitle}</p>
        </div>
        <Button onClick={() => openModal()} disabled={!category}>
          <Plus className="w-4 h-4 mr-2" />
          {addLabel}
        </Button>
      </div>

      <Card>
        {!isProduct && (
          <nav aria-label="Jenis barang" className="flex gap-6 border-b border-gray-200 px-6">
            {materialTabs.map((option) => (
              <button
                key={option.category}
                type="button"
                aria-pressed={tab === option}
                onClick={() => {
                  if (tab === option) return;
                  setTab(option);
                  setSearch('');
                }}
                className="border-b-2 border-transparent px-1 py-3 text-sm font-semibold text-gray-500 hover:text-blue-700 aria-pressed:border-blue-600 aria-pressed:text-blue-700"
              >
                {option.label}
              </button>
            ))}
          </nav>
        )}
        <CardHeader>
          {!isProduct && stock.isError && (
            <p role="alert" className="mb-3 text-sm text-red-700">
              Stok belum bisa dimuat.{' '}
              <button type="button" className="underline" onClick={() => stock.refetch()}>
                Coba lagi
              </button>
            </p>
          )}
          {categoriesData && !category && (
            <p className="mb-3 text-sm text-amber-700">
              Kategori {categoryName} belum tersedia di master data.
            </p>
          )}
          <div className="flex items-center gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder={isProduct ? 'Cari nama...' : 'Cari ' + itemLabel + '...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading || (!isProduct && stock.isLoading) ? (
            <div className="flex items-center justify-center h-32">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
            </div>
          ) : isProduct ? (
            <ProductTable
              products={products}
              edit={openModal}
              showHpp={setHppProductId}
              remove={(id) => {
                if (confirm('Hapus produk ini?')) deleteMutation.mutate(id);
              }}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama</TableHead>
                  <TableHead>Satuan</TableHead>
                  <TableHead className="text-right">Harga</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-center">Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products?.map((product: any) => (
                  <TableRow key={product.id}>
                    <TableCell className="font-medium">{product.name}</TableCell>
                    <TableCell>{product.unit?.name || '-'}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(product.purchasePrice ?? 0)}
                    </TableCell>
                    <StockCells quantity={stock.isSuccess ? stock.data.get(product.id) ?? 0 : undefined} />
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <History kind="product" unit={product.unit?.name} id={product.id} name={product.name} />
                        <Button variant="ghost" size="sm" onClick={() => openModal(product)}>
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (confirm('Hapus ' + itemLabel + ' ini?')) {
                              deleteMutation.mutate(product.id);
                            }
                          }}
                        >
                          <Trash2 className="w-4 h-4 text-red-500" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {products.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-gray-500 py-8">
                      Tidak ada data
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        title={editingProduct ? 'Ubah ' + itemLabel : addLabel}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="max-h-[70vh] overflow-y-auto space-y-4 px-1">
          <Input
            label="Nama"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Satuan"
              value={formData.unitId}
              onChange={(e) => setFormData({ ...formData, unitId: e.target.value })}
              options={units.map((u: any) => ({ value: u.id, label: u.name }))}
              required
            />
            <Input
              label="Harga" step="any"
              type="number"
              value={formData.price}
              onChange={(e) => setFormData({ ...formData, price: e.target.value })}
              required={!isProduct}
            />
          </div>
          {!isProduct && <Input label="Catatan perubahan harga (opsional)" value={priceNote} maxLength={500} onChange={e=>setPriceNote(e.target.value)} />}
          {isProduct && (
            <Select label="Jenis proses produksi" value={processType}
              onChange={(e) => setProcessType(e.target.value)}
              options={[
                { value: '', label: 'Pilih saat membuat laporan' },
                { value: 'frying', label: 'Penggorengan (kg)' },
                { value: 'processing', label: 'Pengolahan (botol)' },
              ]} />
          )}
          {variant === 'finished' && <CartonEditor rows={cartons} change={setCartons} />}
          {(createMutation.error || updateMutation.error) && <p role="alert" className="text-red-700">
            {getApiErrorMessage(createMutation.error || updateMutation.error)}
          </p>}
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={closeModal}>
              Batal
            </Button>
            <Button
              type="submit"
              isLoading={createMutation.isPending || updateMutation.isPending}
            >
              {editingProduct ? 'Simpan' : 'Buat'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!hppProductId}
        onClose={() => setHppProductId(null)}
        title="Rincian HPP"
        size="lg"
      >
        {hppLoading ? (
          <HppLoadingSpinner />
        ) : hpp?.unitCost != null ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              <span className="font-medium">{hpp.productName}</span> — HPP standar:{' '}
              <span className="font-semibold text-gray-900">
                {formatCurrency(hpp.unitCost)}
              </span>
              / satuan
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bahan</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Harga</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(hpp.lines || []).map((line: any) => (
                  <TableRow key={line.materialId}>
                    <TableCell>
                      {line.materialName}
                      {line.priceSource === 'bom_standard' && (
                        <span className="text-xs text-blue-600 ml-1">(dari BOM)</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">{line.quantity}</TableCell>
                    <TableCell className="text-right">{formatCurrency(line.unitPrice)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(line.subtotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {hpp.laborUnitCost > 0 && (
              <p className="text-sm">
                Tenaga (per satuan): {formatCurrency(hpp.laborUnitCost)}
              </p>
            )}
            {(hpp.warnings || []).length > 0 && (
              <ul className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 list-disc pl-5">
                {hpp.warnings.map((w: string, i: number) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="text-sm text-red-600">
            {hppError ? getApiErrorMessage(hppError) : 'Data HPP tidak tersedia.'}
          </p>
        )}
      </Modal>
    </div>
  );
}

function HppLoadingSpinner() {
  return (
    <div className="flex justify-center py-8">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
    </div>
  );
}
