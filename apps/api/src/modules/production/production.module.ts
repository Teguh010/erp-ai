import { CostController } from './cost.controller';
import { WorkReportController } from './work-report.controller';
import { Module } from '@nestjs/common';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';
import { InventoryModule } from '../inventory/inventory.module';

@Module({
  imports: [InventoryModule],
  controllers: [ProductionController, WorkReportController, CostController],
  providers: [ProductionService],
  exports: [ProductionService],
})
export class ProductionModule {}
