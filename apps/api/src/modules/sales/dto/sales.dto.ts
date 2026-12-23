import { CartonDto } from '../../inventory/dto/inventory.dto';
import {
  IsString,
  IsInt,
  IsBoolean,
  Min,
  Max,
  MaxLength,
  Matches,
  IsObject,
  ArrayMinSize,
  IsNumber,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateNested,
  IsDateString,
  ValidateIf,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { InvoiceStatus, SalesOrderStatus } from '@prisma/client';

export class CreateSalesOrderItemDto {
  @IsString()
  productId: string;

  @IsNumber()
  quantity: number;

  @IsNumber()
  price: number;
}

export class CreateSalesOrderDto {
  @IsString()
  customerId: string;

  @IsOptional()
  @IsDateString()
  expectedDeliveryDate?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSalesOrderItemDto)
  items: CreateSalesOrderItemDto[];
}

export class UpdateSalesOrderStatusDto {
  @IsEnum(SalesOrderStatus)
  status: SalesOrderStatus;

  @IsOptional()
  @IsDateString()
  shippingDate?: string;

  @IsOptional()
  @IsDateString()
  receivedDate?: string;

  @IsOptional()
  @IsDateString()
  productReviewDate?: string;

  @IsOptional()
  @IsDateString()
  poReceivedDate?: string;
}

export class PatchSalesOrderMilestonesDto {
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsDateString()
  shippingDate?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsDateString()
  receivedDate?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsDateString()
  productReviewDate?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsDateString()
  poReceivedDate?: string;

  /** Set to ISO date string, or `null` in JSON to clear */
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '' && v !== undefined)
  @IsDateString()
  expectedDeliveryDate?: string | null;
}

export class CreateCustomerDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

export class IssuerDto {
  @IsString() @Matches(/\S/) @MaxLength(160) name: string;
  @IsOptional() @MaxLength(400) address?: string;
  @IsOptional()
  @MaxLength(1200000)
  @Matches(/^(?:data:image\/png;base64,[a-zA-Z0-9+/]+=*)?$/)
  logo?: string;
  @IsOptional() @MaxLength(120) bank?: string;
  @IsOptional() @MaxLength(120) account?: string;
  @IsOptional() @MaxLength(120) holder?: string;
  @IsOptional() @MaxLength(120) signer?: string;
}

export class ShipmentDto {
  @IsOptional() @MaxLength(400) address?: string;
  @IsOptional() @MaxLength(120) attention?: string;
  @IsOptional() @MaxLength(400) notify?: string;
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @MaxLength(120) loading?: string;
  @IsOptional() @MaxLength(120) port?: string;
  @IsOptional() @MaxLength(120) destination?: string;
}

export class CreateInvoiceItemDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CartonDto)
  carton?: CartonDto;

  @IsString()
  productId: string;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;
}

export class CreateInvoiceDto {
  @IsOptional() @IsBoolean() proforma?: boolean;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => IssuerDto)
  issuer?: IssuerDto;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ShipmentDto)
  shipment?: ShipmentDto;
  @IsString()
  customerId: string;

  @IsDateString()
  date: string;

  @IsOptional()
  @IsString()
  salesOrderId?: string;

  @IsOptional()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;

  @IsOptional()
  @IsString()
  notes?: string;

  @ArrayMinSize(1)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceItemDto)
  items: CreateInvoiceItemDto[];
}

export class UpdateInvoiceDto {
  @IsOptional()
  @IsDateString()
  date?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  salesOrderId?: string;

  @IsOptional()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @ArrayMinSize(1)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceItemDto)
  items?: CreateInvoiceItemDto[];
}
