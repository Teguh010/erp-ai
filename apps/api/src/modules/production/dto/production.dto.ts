import {
  IsString,
  IsInt,
  IsUUID,
  IsOptional,
  IsArray,
  ValidateNested,
  IsDateString,
  IsEnum,
  Min,
  IsNumber,
} from 'class-validator';
import { Type } from 'class-transformer';

export class BOMItemDto {
  @IsUUID()
  materialId: string;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;
}

export class CreateBOMDto {
  @IsUUID()
  productId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BOMItemDto)
  items: BOMItemDto[];
}

export class UpdateBOMDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BOMItemDto)
  @IsOptional()
  items?: BOMItemDto[];
}

export enum ProductionStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export class CreateProductionOrderDto {
  @IsUUID()
  bomId: string;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;

  @IsDateString()
  @IsOptional()
  scheduledDate?: string;

  @IsOptional()
  @IsDateString()
  plannedEndDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateProductionOrderDto {
  @IsEnum(ProductionStatus)
  @IsOptional()
  status?: ProductionStatus;

  @IsDateString()
  @IsOptional()
  scheduledDate?: string;
}

// ==================== SUPPLIER ====================
export class CreateSupplierDto {
  @IsString()
  name: string;

  @IsString()
  contact: string;

  @IsString()
  email: string;
}

export class UpdateSupplierDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  contact?: string;

  @IsString()
  @IsOptional()
  email?: string;
}

// ==================== PURCHASE ORDER ====================
export class PurchaseOrderItemDto {
  @IsUUID()
  productId: string;

  /** Number of cartons */
  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  unitsPerCarton: number;

  /** Price per carton (IDR) */
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  unitPrice: number;

  /** m³ per carton; optional */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  volumePerCartonM3?: number;

  /**
   * Total m³ for the line. Omit to auto-calculate as quantity × volumePerCartonM3 when per-carton is set.
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  volumeAllCartonM3?: number;
}

export class CreatePurchaseOrderDto {
  @IsUUID()
  supplierId: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsDateString()
  expectedDeliveryDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemDto)
  items: PurchaseOrderItemDto[];
}

export enum POStatus {
  DRAFT = 'DRAFT',
  APPROVED = 'APPROVED',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export class UpdatePurchaseOrderStatusDto {
  @IsEnum(POStatus)
  status: POStatus;
}

// ==================== LAPORAN PACKAGING ====================
export class CreatePackagingReportDto {
  @IsDateString()
  date: string;

  @IsString()
  aktivitas: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  tenagaPerempuan?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  tenagaLaki?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  hasilPackaging?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  hpp?: number;
}

export class UpdatePackagingReportDto {
  @IsDateString()
  @IsOptional()
  date?: string;

  @IsString()
  @IsOptional()
  aktivitas?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  tenagaPerempuan?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  tenagaLaki?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  hasilPackaging?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  hpp?: number;
}
