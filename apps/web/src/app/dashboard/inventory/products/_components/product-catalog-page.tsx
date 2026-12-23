'use client';

import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import ProductTable from './ProductTable';
import CartonEditor from './CartonEditor';
import { withPackaging, type Carton } from '@/lib/cartons';
import { getApiErrorMessage, formatCurrency } from '@/lib/utils';
import {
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
const SEMI_FINISHED_CATEGORY_NAME = 'Barang Setengah Jadi';
const MATERIAL_CATEGORY_NAMES = ['Bahan Baku', 'Bahan Tambahan', 'Kemasan'] as const;

export type ProductCatalogVariant = 'finished' | 'materials' | 'semi-finished';

export function ProductCatalogPage({ variant }: { variant: ProductCatalogVariant }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [cartons, setCartons] = useState<Carton[]>([]);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: '',
    categoryId: '',
    unitId: '',
    purchasePrice: '',
    salePrice: '',
  });
  const [hppProductId, setHppProductId] = useState<string | null>(null);

  const listParams = useMemo(
    () => ({
      limit: 500,
      search: search.trim() ? search.trim() : undefined,
      ...(variant === 'finished'
        ? { finishedGoodsOnly: true as const }
        : variant === 'semi-finished'
          ? { semiFinishedGoodsOnly: true as const }
          : { procurementItemsOnly: true as const }),
    }),
    [search, variant],
  );

  const { data: productsData, isLoading } = useQuery({
    queryKey: ['products', variant, listParams],
    queryFn: () => api.getProducts(listParams),
  });

  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
  });

  const { data: unitsData } = useQuery({
    queryKey: ['units'],
    queryFn: () => api.getUnits(),
  });

  const products = Array.isArray(productsData?.data)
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

  const categoryOptions = useMemo(() => {
    if (variant === 'finished') {
      return categories.filter((c: any) => c.name === FINISHED_CATEGORY_NAME);
    }
    if (variant === 'semi-finished') {
      return categories.filter((c: any) => c.name === SEMI_FINISHED_CATEGORY_NAME);
    }
    return categories.filter((c: any) =>
      MATERIAL_CATEGORY_NAMES.includes(c.name as (typeof MATERIAL_CATEGORY_NAMES)[number]),
    );
  }, [categories, variant]);

  const modalCategoryOptions = useMemo(() => {
    if (!editingProduct) return categoryOptions;
    const cur = categories.find((c: any) => c.id === editingProduct.categoryId);
    if (!cur) return categoryOptions;
    if (categoryOptions.some((c: any) => c.id === cur.id)) return categoryOptions;
    return [...categoryOptions, cur];
  }, [editingProduct, categoryOptions, categories]);

  const title =
    variant === 'finished'
      ? 'Produk'
      : variant === 'semi-finished'
        ? 'Barang setengah jadi'
        : 'Bahan & kemasan';
  const subtitle =
    variant === 'finished'
      ? 'Harga per satuan stok dan rincian kemasan untuk invoice'
      : variant === 'semi-finished'
        ? 'Setengah jadi (mis. krupuk mentah) — HPP dari resep BOM'
        : 'Bahan baku, tambahan, dan kemasan untuk produksi dan pembelian';
  const addLabel =
    variant === 'finished'
      ? 'Tambah produk'
      : variant === 'semi-finished'
        ? 'Tambah setengah jadi'
        : 'Tambah bahan / kemasan';
  const isProduct = variant === 'finished';
  const showHpp = variant === 'finished' || variant === 'semi-finished';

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
    setCartons((product?.cartons ?? []).map(withPackaging));
    createMutation.reset();
    updateMutation.reset();
    if (product) {
      setEditingProduct(product);
      setFormData({
        name: product.name,
        categoryId: product.categoryId,
        unitId: product.unitId || '',
        purchasePrice: (product.purchasePrice ?? 0).toString(),
        salePrice: (product.salePrice ?? 0).toString(),
      });
    } else {
      setEditingProduct(null);
      setFormData({
        name: '',
        categoryId: categoryOptions[0]?.id || '',
        unitId: units[0]?.id || '',
        purchasePrice: '',
        salePrice: '',
      });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingProduct(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const data = {
      ...formData,
      cartons: variant === 'finished' ? cartons : undefined,
      purchasePrice:
        isProduct && editingProduct ? undefined : variant === 'materials' ? parseFloat(formData.purchasePrice) : 0,
      salePrice:
        variant === 'semi-finished'
          ? undefined
          : formData.salePrice === '' ? undefined : Number(formData.salePrice),
    };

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
        <Button onClick={() => openModal()} disabled={!editingProduct && categoryOptions.length === 0}>
          <Plus className="w-4 h-4 mr-2" />
          {addLabel}
        </Button>
      </div>

      {!editingProduct && categoryOptions.length === 0 && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          Belum ada kategori yang sesuai di master data. Pastikan seed atau kategori (
          {variant === 'finished'
            ? FINISHED_CATEGORY_NAME
            : variant === 'semi-finished'
              ? SEMI_FINISHED_CATEGORY_NAME
              : MATERIAL_CATEGORY_NAMES.join(', ')}
          ) sudah
          ada.
        </p>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder="Cari nama..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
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
                  <TableHead>Kategori</TableHead>
                  <TableHead>Satuan</TableHead>
                  <TableHead>Harga beli</TableHead>
                  {variant !== 'semi-finished' && <TableHead>Harga jual</TableHead>}
                  {showHpp && <TableHead>HPP / satuan</TableHead>}
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products?.map((product: any) => (
                  <TableRow key={product.id}>
                    <TableCell className="font-medium">{product.name}</TableCell>
                    <TableCell>{product.category?.name || '-'}</TableCell>
                    <TableCell>{product.unit?.name || '-'}</TableCell>
                    <TableCell>
                      {variant === 'semi-finished'
                        ? '—'
                        : formatCurrency(product.purchasePrice ?? 0)}
                    </TableCell>
                    {variant !== 'semi-finished' && (
                      <TableCell>{formatCurrency(product.salePrice ?? 0)}</TableCell>
                    )}
                    {showHpp && (
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setHppProductId(product.id)}
                        >
                          Lihat HPP
                        </Button>
                      </TableCell>
                    )}
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => openModal(product)}>
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (confirm('Hapus produk ini?')) {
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
        title={editingProduct ? 'Ubah produk' : addLabel}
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
            {!isProduct && (
              <Select
                label="Kategori"
                value={formData.categoryId}
                onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                options={modalCategoryOptions.map((c: any) => ({ value: c.id, label: c.name }))}
                required
              />
            )}
            <Select
              label="Satuan"
              value={formData.unitId}
              onChange={(e) => setFormData({ ...formData, unitId: e.target.value })}
              options={units.map((u: any) => ({ value: u.id, label: u.name }))}
              required
            />
            {variant === 'materials' && (
              <Input
                label="Harga beli"
                type="number"
                value={formData.purchasePrice}
                onChange={(e) => setFormData({ ...formData, purchasePrice: e.target.value })}
                required
              />
            )}
            {variant === 'semi-finished' && (
              <p className="col-span-2 text-sm text-gray-500">
                HPP dihitung dari BOM. Harga beli master tidak dipakai untuk setengah jadi.
              </p>
            )}
            {variant !== 'semi-finished' && (
              <Input
                label={isProduct ? 'Harga' : 'Harga jual'}
                type="number"
                value={formData.salePrice}
                onChange={(e) => setFormData({ ...formData, salePrice: e.target.value })}
              />
            )}
          </div>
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
