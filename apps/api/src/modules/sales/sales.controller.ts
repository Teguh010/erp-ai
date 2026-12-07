import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Patch,
  Put,
  Delete,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SalesService } from './sales.service';
import {
  CreateSalesOrderDto,
  UpdateSalesOrderStatusDto,
  CreateCustomerDto,
  PatchSalesOrderMilestonesDto,
  CreateInvoiceDto,
  UpdateInvoiceDto,
} from './dto/sales.dto';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { Request } from 'express';

@Controller('sales')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post('customers')
  createCustomer(@Body() createDto: CreateCustomerDto) {
    return this.salesService.createCustomer(createDto);
  }

  @Get('customers')
  getAllCustomers() {
    return this.salesService.getAllCustomers();
  }

  @Post('orders')
  createSalesOrder(@Body() createDto: CreateSalesOrderDto) {
    return this.salesService.createSalesOrder(createDto);
  }

  @Get('orders')
  getSalesOrders() {
    return this.salesService.getSalesOrders();
  }

  @Get('orders/:id')
  getSalesOrderById(@Param('id') id: string) {
    return this.salesService.getSalesOrderById(id);
  }

  @Patch('orders/:id/status')
  updateSalesOrderStatus(
    @Param('id') id: string,
    @Body() updateDto: UpdateSalesOrderStatusDto,
    @Req() req: Request,
  ) {
    const userId = (req.user as { sub: string }).sub;
    return this.salesService.updateSalesOrderStatus(id, updateDto, userId);
  }

  @Patch('orders/:id/milestones')
  patchSalesOrderMilestones(
    @Param('id') id: string,
    @Body() dto: PatchSalesOrderMilestonesDto,
  ) {
    return this.salesService.patchSalesOrderMilestones(id, dto);
  }

  // ==================== INVOICES (Super Admin only) ====================
  @Post('invoices')
  @Roles('SUPER_ADMIN')
  createInvoice(@Body() dto: CreateInvoiceDto) {
    return this.salesService.createInvoice(dto);
  }

  @Get('invoices')
  @Roles('SUPER_ADMIN')
  getInvoices() {
    return this.salesService.getInvoices();
  }

  @Get('invoices/:id')
  @Roles('SUPER_ADMIN')
  getInvoiceById(@Param('id') id: string) {
    return this.salesService.getInvoiceById(id);
  }

  @Put('invoices/:id')
  @Roles('SUPER_ADMIN')
  updateInvoice(@Param('id') id: string, @Body() dto: UpdateInvoiceDto) {
    return this.salesService.updateInvoice(id, dto);
  }

  @Delete('invoices/:id')
  @Roles('SUPER_ADMIN')
  deleteInvoice(@Param('id') id: string) {
    return this.salesService.deleteInvoice(id);
  }
}