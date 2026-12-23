import { CustomerPoController } from './customer-po.controller';
import { Module } from '@nestjs/common';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { DatabaseModule } from '../../database/database.module';
import { InventoryModule } from '../inventory/inventory.module';

@Module({
  imports: [DatabaseModule, InventoryModule],
  controllers: [SalesController, CustomerPoController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
