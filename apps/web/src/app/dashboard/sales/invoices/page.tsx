'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatCurrency, formatDate, getApiErrorMessage } from '@/lib/utils';
import {
  Card,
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
  Badge,
} from '@/components/ui';
import InvoicePrint, { type PrintableInvoice } from './InvoicePrint';
import { Plus, Printer, Trash2 } from 'lucide-react';

import {
  type Carton,
  type Issuer,
  type Shipment,
  dimensions,
  formatVolume,
  volume,
} from '@/lib/cartons';

type Product = { id: string; name: string; salePrice?: number; cartons?: Carton[] };

interface InvoiceLine {
  carton?: Carton;
  productId: string;
  quantity: number;
  unitPrice: number;
}

export default function InvoicesPage() {
  const [proforma, setProforma] = useState(false);
  const [shipment, setShipment] = useState<Shipment>({});
  const [variant, setVariant] = useState(0);
  const [preview, setPreview] = useState(false);
  const [printing, setPrinting] = useState<PrintableInvoice | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, _hasHydrated } = useAuthStore();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    customerId: '',
    date: new Date().toISOString().slice(0, 10),
    notes: '',
    status: 'DRAFT' as const,
    items: [] as InvoiceLine[],
  });
  const [newItem, setNewItem] = useState({ productId: '', quantity: '', unitPrice: '' });

  useEffect(() => {
    if (_hasHydrated && user?.role !== 'SUPER_ADMIN') {
      router.replace('/dashboard');
    }
  }, [_hasHydrated, user, router]);

  const { data: invoicesData, isLoading } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => api.getInvoices(),
    enabled: user?.role === 'SUPER_ADMIN',
  });

  const { data: customersData, error: customerError } = useQuery({
    queryKey: ['customers'],
    queryFn: () => api.getCustomers(),
    enabled: user?.role === 'SUPER_ADMIN',
  });

  const { data: productsData } = useQuery({
    queryKey: ['products', 'finished-invoice'],
    queryFn: () => api.getProducts({ finishedGoodsOnly: true, limit: 500 }),
    enabled: user?.role === 'SUPER_ADMIN',
  });

  const invoices = Array.isArray(invoicesData?.data)
    ? invoicesData.data
    : (invoicesData?.data?.data ?? []);
  const customers = customersData?.data || [];
  const products = Array.isArray(productsData?.data)
    ? productsData.data
    : (productsData?.data?.data ?? []);

  const product: Product | undefined = products.find((p: Product) => p.id === newItem.productId);
  const cartons = product?.cartons ?? [];
  const carton = proforma ? cartons[variant] : undefined;
  const createMutation = useMutation({
    mutationFn: (data: Parameters<typeof api.createInvoice>[0]) => api.createInvoice(data),
    onError: (err) => setError('Gagal menyimpan invoice. ' + getApiErrorMessage(err)),
    onSuccess: (response) => {
      setPreview(false);
      setShipment({});
      setProforma(false);
      setVariant(0);
      setSuccess(`Invoice ${response.data?.number ?? ''} berhasil disimpan.`);
      setError('');
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      setIsModalOpen(false);
      setFormData({
        customerId: '',
        date: new Date().toISOString().slice(0, 10),
        notes: '',
        status: 'DRAFT',
        items: [],
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteInvoice(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['invoices'] }),
  });

  if (!_hasHydrated || user?.role !== 'SUPER_ADMIN') {
    return (
      <div className="flex justify-center py-16">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  const addItem = () => {
    const quantity = Number(newItem.quantity);
    const price = Number(newItem.unitPrice);
    if (proforma && (!carton || !Number.isSafeInteger(price))) {
      setError('Pilih kemasan dan isi harga per pack dalam rupiah bulat.');
      return;
    }
    const unitPrice = carton ? price * carton.packs : price;
    if (
      !newItem.productId ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      !newItem.unitPrice ||
      !Number.isFinite(unitPrice) ||
      unitPrice < 0
    ) {
      setError('Pilih produk, isi Qty dengan bilangan bulat positif dan isi harga satuan.');
      return;
    }
    setError('');
    setFormData({
      ...formData,
      items: [
        ...formData.items,
        {
          productId: newItem.productId,
          carton: carton ? { ...carton, price } : undefined,
          quantity,
          unitPrice,
        },
      ],
    });
    setNewItem({ productId: '', quantity: '', unitPrice: '' });
  };

  const total = formData.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (createMutation.isPending) return;
    if (!customers.some((c: { id: string }) => c.id === formData.customerId)) {
      setError('Pilih customer terlebih dahulu.');
      return;
    }
    if (!formData.date) {
      setError('Isi tanggal invoice.');
      return;
    }
    if (!formData.items.length || newItem.productId || newItem.quantity || newItem.unitPrice) {
      setError('Lengkapi item dan klik Tambah baris sebelum menyimpan invoice.');
      return;
    }
    setError('');
    if (proforma) setPreview(true);
    else persist();
  };

  function persist(issuer?: Issuer) {
    setError('');
    createMutation.mutate({
      proforma,
      issuer,
      shipment: proforma ? { ...shipment, date: shipment.date || undefined } : undefined,
      customerId: formData.customerId,
      date: formData.date,
      notes: formData.notes || undefined,
      status: formData.status,
      items: formData.items,
    });
  }

  const customer = customers.find((c: { id: string }) => c.id === formData.customerId);
  const totalVolume = formData.items.reduce(
    (sum, i) => sum + (i.carton ? volume(i.carton, i.quantity) : 0),
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Invoice</h1>
          <p className="text-gray-500">Invoice terpisah · <Link className="text-blue-700 underline" href="/dashboard/sales/customer-pos">Buka dokumen per PO</Link></p>
        </div>
        <Button
          onClick={() => {
            setSuccess('');
            setError('');
            setIsModalOpen(true);
          }}
        >
          <Plus className="w-4 h-4 mr-2" />
          Buat invoice
        </Button>
      </div>

      {success && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">
          {success}
        </p>
      )}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center h-32 items-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nomor</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv: any) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-medium">
                      {inv.number}
                      {inv.proforma && <div className="text-xs text-blue-700">Proforma</div>}
                    </TableCell>
                    <TableCell>{formatDate(inv.date)}</TableCell>
                    <TableCell>{inv.customer?.name}</TableCell>
                    <TableCell>
                      <Badge>{inv.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(inv.totalAmount)}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" onClick={() => setPrinting(inv)}>
                        <Printer className="w-4 h-4 mr-1" /> Cetak
                      </Button>
                      <Button
                        aria-label="Hapus invoice"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (confirm('Hapus invoice ini?')) {
                            deleteMutation.mutate(inv.id);
                          }
                        }}
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {invoices.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-gray-500 py-8">
                      Belum ada invoice
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {preview && customer && (
        <InvoicePrint
          userId={user.id}
          submit={persist}
          saving={createMutation.isPending}
          error={error}
          close={() => {
            if (!createMutation.isPending) setPreview(false);
          }}
          invoice={{
            ...formData,
            proforma,
            number: 'Pratinjau',
            customer,
            shipment: { ...shipment, phone: customer.phone },
            totalAmount: total,
            items: formData.items.map((i, idx) => ({
              ...i,
              id: String(idx),
              subtotal: i.quantity * i.unitPrice,
              product: { name: products.find((p: Product) => p.id === i.productId)?.name || '' },
            })),
          }}
        />
      )}
      {printing && <InvoicePrint invoice={printing} userId={user.id} close={() => setPrinting(null)} />}
      <Modal
        isOpen={isModalOpen && !preview}
        onClose={() => setIsModalOpen(false)}
        title="Buat invoice"
        size="lg"
      >
        <form
          noValidate
          onSubmit={handleSubmit}
          className="max-h-[70vh] overflow-y-auto space-y-4 px-1 pb-1"
        >
          <Select
            label="Jenis invoice"
            id="invoice-type"
            value={proforma ? 'proforma' : 'regular'}
            options={[
              { value: 'regular', label: 'Invoice biasa' },
              { value: 'proforma', label: 'Proforma Invoice (ekspor)' },
            ]}
            onChange={(e) => {
              if (formData.items.length && !confirm('Ganti jenis dan kosongkan daftar item?')) return;
              setProforma(e.target.value === 'proforma');
              setVariant(0);
              setFormData({ ...formData, items: [] });
              setNewItem({ productId: '', quantity: '', unitPrice: '' });
              setError('');
            }}
          />
          <Select
            id="invoice-customer"
            label="Customer"
            value={formData.customerId}
            onChange={(e) => {
              setError('');
              setFormData({ ...formData, customerId: e.target.value });
            }}
            options={[
              { value: '', label: 'Pilih customer…' },
              ...customers.map((c: { id: string; name: string }) => ({ value: c.id, label: c.name })),
            ]}
            error={customerError ? getApiErrorMessage(customerError) : undefined}
            required
          />
          <Input
            label="Tanggal"
            type="date"
            value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            required
          />
          <Select
            label="Status"
            value={formData.status}
            onChange={(e) =>
              setFormData({
                ...formData,
                status: e.target.value as 'DRAFT',
              })
            }
            options={[
              { value: 'DRAFT', label: 'Draft' },
              { value: 'ISSUED', label: 'Issued' },
              { value: 'PAID', label: 'Paid' },
            ]}
          />
          {proforma && (
            <details className="rounded border border-gray-200 p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Penerima & pengiriman (opsional)
              </summary>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['address', 'Alamat penerima'],
                    ['attention', 'Attn'],
                    ['notify', 'Notify party'],
                    ['date', 'Tanggal pengiriman'],
                    ['loading', 'Port of loading'],
                    ['port', 'Destination port'],
                    ['destination', 'Final destination'],
                  ] as const
                ).map(([k, label]) => (
                  <Input
                    key={k}
                    type={k === 'date' ? 'date' : 'text'}
                    maxLength={k === 'address' || k === 'notify' ? 400 : 120}
                    label={label}
                    value={shipment[k] ?? ''}
                    onChange={(e) => setShipment({ ...shipment, [k]: e.target.value })}
                  />
                ))}
              </div>
            </details>
          )}
          <Input
            label="Catatan"
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          />

          <div className="border rounded-lg p-3 space-y-3">
            <p className="text-sm font-medium">Item</p>
            <Select
              label="Produk"
              value={newItem.productId}
              onChange={(e) => {
                const product = products.find((p: Product) => p.id === e.target.value);
                setVariant(0);
                setNewItem({
                  productId: e.target.value,
                  quantity: '',
                  unitPrice: String(
                    (proforma ? product?.cartons?.[0]?.price : product?.salePrice) ?? '',
                  ),
                });
              }}
              options={[
                { value: '', label: 'Produk' },
                ...products.map((p: Product) => ({ value: p.id, label: p.name })),
              ]}
            />
            {proforma &&
              product &&
              (carton ? (
                <Select
                  label="Kemasan"
                  value={variant}
                  options={cartons.map((c: Carton, i: number) => ({
                    value: String(i),
                    label: [
                      c.code,
                      c.grams + ' g',
                      c.packs + ' pack',
                      dimensions(c) + ' cm',
                      formatCurrency(c.price),
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  }))}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    setVariant(idx);
                    setNewItem({ ...newItem, unitPrice: String(cartons[idx].price) });
                  }}
                />
              ) : (
                <p className="text-sm text-amber-800">
                  Kemasan belum ada. Buka Inventory → Produk jadi → Ubah produk → Tambah kemasan.
                </p>
              ))}
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                min={1}
                step={1}
                label={proforma ? 'Jumlah karton' : 'Qty'}
                placeholder="Qty"
                value={newItem.quantity}
                onChange={(e) => setNewItem({ ...newItem, quantity: e.target.value })}
              />
              <Input
                type="number"
                min={0}
                label={proforma ? 'Harga / pack (Rp)' : 'Harga satuan (Rp)'}
                placeholder="Harga"
                value={newItem.unitPrice}
                onChange={(e) => setNewItem({ ...newItem, unitPrice: e.target.value })}
              />
            </div>
            {carton && (
              <p className="text-sm text-blue-800">
                {formatCurrency(carton.packs * Number(newItem.unitPrice))} / karton ·{' '}
                {formatVolume(volume(carton, Number(newItem.quantity)))} m³
              </p>
            )}
            <Button type="button" variant="outline" size="sm" onClick={addItem}>
              Tambah baris
            </Button>
            {formData.items.length > 0 && (
              <ul className="text-sm text-gray-600 space-y-1">
                {formData.items.map((item, idx) => {
                  const p = products.find((x: any) => x.id === item.productId);
                  return (
                    <li key={idx}>
                      {p?.name ?? item.productId} × {item.quantity} @ {formatCurrency(item.unitPrice)}
                      {item.carton && (
                        <span>
                          {' '}
                          {item.carton.code && ' · ' + item.carton.code} · {item.carton.packs}{' '}
                          pack/karton · {formatVolume(volume(item.carton, item.quantity))} m³
                        </span>
                      )}
                      <button
                        type="button"
                        className="ml-2 text-red-700"
                        onClick={() =>
                          setFormData({ ...formData, items: formData.items.filter((_, i) => i !== idx) })
                        }
                      >
                        Hapus
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="text-sm font-semibold">Total: {formatCurrency(total)}</p>
            {proforma && (
              <p>
                {formData.items.reduce((sum, i) => sum + i.quantity, 0)} karton ·{' '}
                {formatVolume(totalVolume)} m³
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              {proforma ? 'Pilih PT & pratinjau' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
