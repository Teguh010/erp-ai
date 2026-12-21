'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getApiErrorMessage, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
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
  Badge,
} from '@/components/ui';
import { Plus, Play, CheckCircle, Eye } from 'lucide-react';

export default function ProductionOrdersPage() {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [formData, setFormData] = useState({
    bomId: '',
    quantity: '',
    scheduledDate: '',
    plannedEndDate: '',
    notes: '',
  });

  const { data: ordersData, isLoading } = useQuery({
    queryKey: ['productionOrders'],
    queryFn: () => api.getProductionOrders(),
  });

  const { data: bomsData } = useQuery({
    queryKey: ['boms'],
    queryFn: () => api.getBOMs(),
  });

  const { data: warehousesData } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.getWarehouses(),
  });

  // Handle both plain array and paginated { data: { data: [], meta } } API shapes
  const orders = Array.isArray(ordersData?.data)
    ? ordersData.data
    : ordersData?.data?.data ?? [];
  const boms = Array.isArray(bomsData?.data)
    ? bomsData.data
    : bomsData?.data?.data ?? [];
  const warehouses = Array.isArray(warehousesData?.data)
    ? warehousesData.data
    : warehousesData?.data?.data ?? [];

  const createMutation = useMutation({
    mutationFn: api.createProductionOrder.bind(api),
    onError: (error) => alert(getApiErrorMessage(error, 'Transaksi produksi gagal')),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['productionOrders'] });
      setIsModalOpen(false);
      resetForm();
    },
  });

  const startMutation = useMutation({
    mutationFn: ({ id, warehouseId }: { id: string; warehouseId: string }) =>
      api.startProduction(id, warehouseId),
    onError: (error) => alert(getApiErrorMessage(error, 'Transaksi produksi gagal')),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['productionOrders'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
    },
  });

  const completeMutation = useMutation({
    mutationFn: ({ id, warehouseId }: { id: string; warehouseId: string }) =>
      api.completeProduction(id, warehouseId),
    onError: (error) => alert(getApiErrorMessage(error, 'Transaksi produksi gagal')),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['productionOrders'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
    },
  });

  const resetForm = () => {
    setFormData({
      bomId: '',
      quantity: '',
      scheduledDate: '',
      plannedEndDate: '',
      notes: '',
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      bomId: formData.bomId,
      scheduledDate: formData.scheduledDate || undefined,
      plannedEndDate: formData.plannedEndDate || undefined,
      notes: formData.notes.trim() || undefined,
      quantity: Number(formData.quantity),
    });
  };

  const [chosenWarehouse, setChosenWarehouse] = useState('');
  const warehouseId = chosenWarehouse || warehouses[0]?.id;
  const actionDisabled = !warehouseId || startMutation.isPending || completeMutation.isPending;

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'info' | 'warning' | 'success' | 'danger'> = {
      PENDING: 'info',
      IN_PROGRESS: 'warning',
      COMPLETED: 'success',
      CANCELLED: 'danger',
    };
    return <Badge variant={variants[status] || 'default'}>{status.replace('_', ' ')}</Badge>;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Production Orders</h1>
          {warehouses.length > 1 ? (
            <Select label="Gudang produksi" value={warehouseId}
              options={warehouses.map((w: any) => ({ value: w.id, label: w.name }))}
              onChange={(e) => setChosenWarehouse(e.target.value)} />
          ) : (
            <p className="text-gray-500">Gudang produksi: {warehouses[0]?.name ?? 'Belum tersedia'}</p>
          )}
        </div>
        <Button onClick={() => setIsModalOpen(true)}>
          <Plus className="w-4 h-4 mr-2" />
          New Order
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center h-32">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order #</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">HPP aktual</TableHead>
                  <TableHead>Planned Start</TableHead>
                  <TableHead>Planned End</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order: any) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono text-sm">
                      {order.id.slice(0, 8).toUpperCase()}
                    </TableCell>
                    <TableCell className="font-medium">
                      {order.bom?.product?.name ?? order.product?.name ?? '—'}
                    </TableCell>
                    <TableCell className="text-right">{order.quantity}</TableCell>
                    <TableCell>{getStatusBadge(order.status)}</TableCell>
                    <TableCell className="text-right">
                      {order.status === 'COMPLETED' && order.hppUnit > 0
                        ? formatCurrency(order.hppUnit)
                        : '—'}
                    </TableCell>
                    <TableCell>
                      {order.scheduledDate ? formatDate(order.scheduledDate) : '-'}
                    </TableCell>
                    <TableCell>
                      {order.plannedEndDate ? formatDate(order.plannedEndDate) : '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedOrder(order);
                            setIsDetailModalOpen(true);
                          }}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        {order.status === 'PENDING' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={actionDisabled}
                            onClick={() => startMutation.mutate({ id: order.id, warehouseId })}
                            title="Start Production"
                          >
                            <Play className="w-4 h-4 text-blue-600" />
                          </Button>
                        )}
                        {order.status === 'IN_PROGRESS' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={actionDisabled}
                            onClick={() => completeMutation.mutate({ id: order.id, warehouseId })}
                            title="Complete Production"
                          >
                            <CheckCircle className="w-4 h-4 text-green-600" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {orders.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-gray-500 py-8">
                      No production orders found
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create Order Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="New Production Order"
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label="Produk dengan resep (BOM)"
            value={formData.bomId}
            onChange={(e) => setFormData({ ...formData, bomId: e.target.value })}
            options={[
              { value: '', label: 'Select Product' },
              ...boms.filter((b: any) => b.items?.length && !b.product.deletedAt).map((b: any) => ({ value: b.id, label: b.product.name })),
            ]}
            required
          />
          <Input
            label="Quantity"
            type="number"
            value={formData.quantity}
            onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
            required
            min={1}
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Planned Start Date"
              type="date"
              value={formData.scheduledDate}
              onChange={(e) => setFormData({ ...formData, scheduledDate: e.target.value })}
            />
            <Input
              label="Planned End Date"
              type="date"
              min={formData.scheduledDate || undefined}
              value={formData.plannedEndDate}
              onChange={(e) => setFormData({ ...formData, plannedEndDate: e.target.value })}
            />
          </div>
          <Input
            label="Notes"
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            placeholder="Additional notes..."
          />
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              Create Order
            </Button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        title={`Order Details - ${selectedOrder?.id.slice(0, 8).toUpperCase()}`}
        size="lg"
      >
        {selectedOrder && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">Product</p>
                <p className="font-medium">
                  {selectedOrder.bom?.product?.name ?? selectedOrder.product?.name}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Quantity</p>
                <p className="font-medium">{selectedOrder.quantity}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Status</p>
                {getStatusBadge(selectedOrder.status)}
              </div>
              <div>
                <p className="text-sm text-gray-500">Created</p>
                <p className="font-medium">{formatDateTime(selectedOrder.createdAt)}</p>
              </div>
              {selectedOrder.status === 'COMPLETED' && (
                <>
                  <div>
                    <p className="text-sm text-gray-500">HPP / unit</p>
                    <p className="font-medium">
                      {selectedOrder.hppUnit > 0
                        ? formatCurrency(selectedOrder.hppUnit)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Total HPP order</p>
                    <p className="font-medium">
                      {selectedOrder.hppTotal > 0
                        ? formatCurrency(selectedOrder.hppTotal)
                        : '—'}
                    </p>
                  </div>
                </>
              )}
            </div>
            {selectedOrder.notes && (
              <div>
                <p className="text-sm text-gray-500">Notes</p>
                <p className="text-gray-700">{selectedOrder.notes}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
