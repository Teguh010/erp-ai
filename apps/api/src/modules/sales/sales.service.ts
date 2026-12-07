import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MovementType } from '../inventory/dto';
import { InventoryService } from '../inventory/inventory.service';
import {
  CreateSalesOrderDto,
  UpdateSalesOrderStatusDto,
  CreateCustomerDto,
  PatchSalesOrderMilestonesDto,
  CreateInvoiceDto,
  UpdateInvoiceDto,
} from './dto/sales.dto';
import { InvoiceStatus, SalesOrderStatus } from '@prisma/client';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async createCustomer(data: CreateCustomerDto) {
    return this.prisma.customer.create({ data });
  }

  async getAllCustomers() {
    return this.prisma.customer.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSalesOrders() {
    return this.prisma.salesOrder.findMany({
      include: {
        customer: true,
        items: {
          include: { product: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSalesOrderById(id: string) {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id },
      include: {
        customer: true,
        items: {
          include: { product: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Sales Order ${id} not found`);
    }

    return order;
  }

  async createSalesOrder(data: CreateSalesOrderDto) {
    // Calculate total amount
    const totalAmount = data.items.reduce((sum, item) => sum + item.quantity * item.price, 0);

    return this.prisma.salesOrder.create({
      data: {
        customerId: data.customerId,
        totalAmount,
        expectedDeliveryDate: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null,
        items: {
          create: data.items.map(item => ({
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
          })),
        },
      },
      include: { customer: true, items: true },
    });
  }

  async updateSalesOrderStatus(id: string, updateDto: UpdateSalesOrderStatusDto, userId: string) {
    const order = await this.getSalesOrderById(id);

    // If changing to SHIPPED and previously not SHIPPED/COMPLETED
    if (updateDto.status === SalesOrderStatus.SHIPPED && order.status !== SalesOrderStatus.SHIPPED && order.status !== SalesOrderStatus.COMPLETED) {
      // Find the Gudang Utama or fallback
      const warehouses = await this.prisma.warehouse.findMany();
      if (warehouses.length === 0) {
         throw new BadRequestException('No warehouse found to deduct stock from');
      }
      const warehouseId = warehouses[0].id;

      // Deduct stock via inventory service
      for (const item of order.items) {
        await this.inventoryService.createStockMovement({
          productId: item.productId,
          warehouseId,
          type: MovementType.OUTBOUND,
          quantity: item.quantity,
          referenceId: `SO-${order.id.substring(0, 8).toUpperCase()}`,
        }, userId);
      }
    }

    const dataToUpdate: any = { status: updateDto.status };
    
    if (updateDto.shippingDate) {
      dataToUpdate.shippingDate = new Date(updateDto.shippingDate);
    }
    if (updateDto.receivedDate) {
      dataToUpdate.receivedDate = new Date(updateDto.receivedDate);
    }
    if (updateDto.productReviewDate) {
      dataToUpdate.productReviewDate = new Date(updateDto.productReviewDate);
    }
    if (updateDto.poReceivedDate) {
      dataToUpdate.poReceivedDate = new Date(updateDto.poReceivedDate);
    }

    return this.prisma.salesOrder.update({
      where: { id },
      data: dataToUpdate,
      include: {
        customer: true,
        items: { include: { product: true } },
      },
    });
  }

  async patchSalesOrderMilestones(id: string, dto: PatchSalesOrderMilestonesDto) {
    await this.getSalesOrderById(id);

    const hasAny = [
      dto.shippingDate,
      dto.receivedDate,
      dto.productReviewDate,
      dto.poReceivedDate,
      dto.expectedDeliveryDate,
    ].some(v => v !== undefined);

    if (!hasAny) {
      throw new BadRequestException('At least one field must be provided');
    }

    const data: Record<string, Date | null> = {};
    if (dto.expectedDeliveryDate !== undefined) {
      data.expectedDeliveryDate =
        dto.expectedDeliveryDate === null || dto.expectedDeliveryDate === ''
          ? null
          : new Date(dto.expectedDeliveryDate);
    }
    if (dto.shippingDate !== undefined) {
      data.shippingDate = new Date(dto.shippingDate);
    }
    if (dto.receivedDate !== undefined) {
      data.receivedDate = new Date(dto.receivedDate);
    }
    if (dto.productReviewDate !== undefined) {
      data.productReviewDate = new Date(dto.productReviewDate);
    }
    if (dto.poReceivedDate !== undefined) {
      data.poReceivedDate = new Date(dto.poReceivedDate);
    }

    return this.prisma.salesOrder.update({
      where: { id },
      data,
      include: { customer: true, items: { include: { product: true } } },
    });
  }

  private async nextInvoiceNumber(): Promise<string> {
    const count = await this.prisma.invoice.count();
    const seq = String(count + 1).padStart(5, '0');
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `INV-${date}-${seq}`;
  }

  async createInvoice(dto: CreateInvoiceDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    if (!customer) {
      throw new NotFoundException(`Customer ${dto.customerId} not found`);
    }

    if (dto.salesOrderId) {
      await this.getSalesOrderById(dto.salesOrderId);
    }

    const totalAmount = dto.items.reduce(
      (sum, item) => sum + item.quantity * item.unitPrice,
      0,
    );
    const number = await this.nextInvoiceNumber();

    return this.prisma.invoice.create({
      data: {
        number,
        date: new Date(dto.date),
        customerId: dto.customerId,
        salesOrderId: dto.salesOrderId ?? null,
        status: dto.status ?? InvoiceStatus.DRAFT,
        totalAmount,
        notes: dto.notes,
        items: {
          create: dto.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            subtotal: item.quantity * item.unitPrice,
          })),
        },
      },
      include: {
        customer: true,
        salesOrder: true,
        items: { include: { product: true } },
      },
    });
  }

  async getInvoices() {
    return this.prisma.invoice.findMany({
      include: {
        customer: true,
        salesOrder: true,
        items: { include: { product: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getInvoiceById(id: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        customer: true,
        salesOrder: true,
        items: { include: { product: true } },
      },
    });
    if (!invoice) {
      throw new NotFoundException(`Invoice ${id} not found`);
    }
    return invoice;
  }

  async updateInvoice(id: string, dto: UpdateInvoiceDto) {
    await this.getInvoiceById(id);

    if (dto.customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
      });
      if (!customer) {
        throw new NotFoundException(`Customer ${dto.customerId} not found`);
      }
    }

    if (dto.salesOrderId) {
      await this.getSalesOrderById(dto.salesOrderId);
    }

    const totalAmount = dto.items
      ? dto.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
      : undefined;

    return this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
        await tx.invoiceItem.createMany({
          data: dto.items.map((item) => ({
            invoiceId: id,
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            subtotal: item.quantity * item.unitPrice,
          })),
        });
      }

      return tx.invoice.update({
        where: { id },
        data: {
          date: dto.date ? new Date(dto.date) : undefined,
          customerId: dto.customerId,
          salesOrderId: dto.salesOrderId,
          status: dto.status,
          notes: dto.notes,
          totalAmount,
        },
        include: {
          customer: true,
          salesOrder: true,
          items: { include: { product: true } },
        },
      });
    });
  }

  async deleteInvoice(id: string) {
    await this.getInvoiceById(id);
    return this.prisma.invoice.delete({ where: { id } });
  }
}
