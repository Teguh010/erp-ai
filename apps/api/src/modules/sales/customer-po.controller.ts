import type { Reports } from '../production/work-report.controller';
import { applyCartonWeight } from '../inventory/carton-weight';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type, Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsUUID,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Prisma } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../database/prisma.service';
import { CartonDto } from '../inventory/dto/inventory.dto';
import { IssuerDto, ShipmentDto } from './dto/sales.dto';

const png = /^(?:data:image\/png;base64,[a-zA-Z0-9+/]+=*)?$/;
class Profile extends IssuerDto {
  @IsOptional() @MaxLength(1200000) @Matches(png) signature?: string;
  @IsOptional() @MaxLength(1200000) @Matches(png) stamp?: string;
}

class Shipping extends ShipmentDto {
  @IsOptional() @MaxLength(160) consignee?: string;
  @IsOptional() @MaxLength(100) phone?: string;
  @IsOptional() @MaxLength(120) container?: string;
}

class Line {
  @IsOptional() @IsUUID() reportId?: string;
  declare reports?: Reports;

  @IsOptional() @IsNumber() @Min(0.001) @Max(1000000) measuredGrossKg?: number;
  @IsOptional() @IsString() productId?: string;
  @Matches(/\S/) @MaxLength(191) description: string;
  @IsObject() @ValidateNested() @Type(() => CartonDto) carton: CartonDto;
  @IsInt() @Min(1) @Max(10000000) ordered: number;
  @IsInt() @Min(0) @Max(10000000) actual: number;
  @IsInt() @Min(0) @Max(10000000) shipped: number;
  @IsOptional() @IsDateString({ strict: true }) expiry?: string;
}

export class OrderData {
  @IsDateString({ strict: true }) date: string;
  @IsObject() @ValidateNested() @Type(() => Profile) issuer: Profile;
  @IsObject() @ValidateNested() @Type(() => Shipping) shipment: Shipping;
  @IsOptional() @MaxLength(3000) notes?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => Line)
  lines: Line[];
}

class Change {
  @IsInt() @Min(0) revision: number;
}

export class SaveOrder extends Change {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Matches(/\S/)
  @MaxLength(80)
  number: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Matches(/\S/)
  @MaxLength(120)
  invoiceNo: string;
  @IsString() customerId: string;
  @IsObject() @ValidateNested() @Type(() => OrderData) payload: OrderData;
}

export function validateOrder(data: OrderData, final = false) {
  let total = 0,
    count = 0;
  for (const line of data.lines) {
    const c = line.carton;
    total += line.shipped * c.packs * c.price;
    count += line.shipped;
    if (!Number.isSafeInteger(total))
      throw new BadRequestException('Total rupiah terlalu besar.');
    applyCartonWeight(c, line.measuredGrossKg);
    if (final && line.shipped > 0 && (!line.expiry || !c.grossKg))
      throw new BadRequestException(
        'Lengkapi berat kotor dan best before untuk ' + line.description,
      );
  }
  if (final && !count)
    throw new BadRequestException('Jumlah pengiriman masih kosong.');
}

export function preserveReports(previous: OrderData, next: OrderData) {
  // Legacy lines have no report ID. Preserve their existing quantity once,
  // but never accept a new manual actual through the PO editor.
  const legacy = previous.lines.filter((l) => !l.reportId && l.actual > 0);
  const tracked = new Map(
    previous.lines.filter((l) => l.reportId).map((l) => [l.reportId, l]),
  );
  for (const line of next.lines) {
    if (!line.reportId) {
      if (line.actual) {
        const match = legacy.findIndex(
          (old) =>
            old.productId === line.productId &&
            old.description === line.description &&
            old.carton.grams === line.carton.grams &&
            old.carton.packs === line.carton.packs &&
            old.carton.code === line.carton.code &&
            old.actual === line.actual,
        );
        if (match < 0)
          throw new BadRequestException(
            'Gunakan Laporan Packing untuk mengubah produksi aktual.',
          );
        legacy.splice(match, 1);
      }
      continue;
    }
    const old = tracked.get(line.reportId);
    if (
      !old ||
      old.productId !== line.productId ||
      old.description !== line.description ||
      old.carton.grams !== line.carton.grams ||
      old.carton.packs !== line.carton.packs ||
      old.carton.code !== line.carton.code
    )
      throw new BadRequestException(
        'Baris dengan laporan tidak bisa diganti produknya.',
      );
    line.reports = old.reports;
    line.actual = old.actual;
    tracked.delete(line.reportId);
  }
  if (
    [...tracked.values()].some(
      (l) => l.reports?.packing?.length || l.reports?.production?.rows.length,
    )
  )
    throw new BadRequestException(
      'Hapus laporan produksi dan packing sebelum menghapus baris PO.',
    );
}

function snapshot(data: object): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(data));
}

@Controller('sales/customer-pos')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('SUPER_ADMIN')
export class CustomerPoController {
  constructor(private db: PrismaService) {}

  @Get('companies')
  companies() {
    return this.db.exportCompany.findMany({ orderBy: { name: 'asc' } });
  }

  @Post('companies')
  addCompany(@Body() profile: Profile) {
    return this.db.exportCompany.create({
      data: { name: profile.name.trim(), profile: snapshot(profile) },
    });
  }

  @Put('companies/:id')
  editCompany(@Param('id') id: string, @Body() profile: Profile) {
    return this.db.exportCompany.update({
      where: { id },
      data: { name: profile.name.trim(), profile: snapshot(profile) },
    });
  }

  @Get()
  async list() {
    const orders = await this.db.customerPO.findMany({
      orderBy: { updatedAt: 'desc' },
    });
    return orders.map(({ payload, ...order }) => {
      const { lines, date, customerName } = payload as unknown as OrderData & {
        customerName: string;
      };
      const sum = (field: 'ordered' | 'actual' | 'shipped') =>
        lines.reduce((s, l) => s + l[field], 0);
      return {
        ...order,
        date,
        customerName,
        ordered: sum('ordered'),
        actual: sum('actual'),
        shipped: sum('shipped'),
      };
    });
  }

  @Get(':id/archive/:revision')
  async archived(
    @Param('id') poId: string,
    @Param('revision') revision: string,
  ) {
    const result = await this.db.customerPOArchive.findUnique({
      where: { poId_revision: { poId, revision: Number(revision) } },
    });
    if (!result) throw new NotFoundException('Versi tidak ditemukan');
    return result.snapshot;
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const order = await this.db.customerPO.findUnique({
      where: { id },
      include: {
        archives: {
          select: { revision: true, finalizedAt: true },
          orderBy: { revision: 'desc' },
        },
      },
    });
    if (!order) throw new NotFoundException('PO tidak ditemukan');
    return order;
  }

  private async fields(dto: SaveOrder) {
    validateOrder(dto.payload);
    const customer = await this.db.customer.findFirst({
      where: { id: dto.customerId, deletedAt: null },
    });
    if (!customer) throw new BadRequestException('Pelanggan tidak ditemukan');
    return {
      customerId: customer.id,
      number: dto.number,
      invoiceNo: dto.invoiceNo,
      payload: snapshot({ ...dto.payload, customerName: customer.name }),
    };
  }

  @Post()
  async create(@Body() dto: SaveOrder) {
    for (const line of dto.payload.lines) {
      delete line.reportId;
      line.actual = 0;
    }
    return this.db.customerPO.create({ data: await this.fields(dto) });
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: SaveOrder) {
    const previous = await this.db.customerPO.findUnique({ where: { id } });
    if (!previous || previous.finalized || previous.revision !== dto.revision)
      throw new ConflictException(
        'PO sudah berubah atau final. Buka ulang PO.',
      );
    preserveReports(previous.payload as unknown as OrderData, dto.payload);
    const fields = await this.fields(dto);
    return this.db.$transaction(async (tx) => {
      const changed = await tx.customerPO.updateMany({
        where: { id, revision: dto.revision, finalized: false },
        data: { ...fields, revision: { increment: 1 } },
      });
      if (!changed.count)
        throw new ConflictException(
          'PO sudah berubah atau final. Buka ulang PO.',
        );
      return tx.customerPO.findUniqueOrThrow({ where: { id } });
    });
  }

  @Post(':id/finalize')
  finalize(@Param('id') id: string, @Body() change: Change) {
    return this.db.$transaction(async (tx) => {
      const changed = await tx.customerPO.updateMany({
        where: { id, revision: change.revision, finalized: false },
        data: { finalized: true },
      });
      if (!changed.count)
        throw new ConflictException('Versi sudah berubah atau final.');
      const order = await tx.customerPO.findUniqueOrThrow({ where: { id } });
      validateOrder(order.payload as unknown as OrderData, true);
      await tx.customerPOArchive.create({
        data: { poId: id, revision: order.revision, snapshot: snapshot(order) },
      });
      return order;
    });
  }

  @Post(':id/revise')
  async revise(@Param('id') id: string, @Body() change: Change) {
    const changed = await this.db.customerPO.updateMany({
      where: { id, revision: change.revision, finalized: true },
      data: { finalized: false, revision: { increment: 1 } },
    });
    if (!changed.count)
      throw new ConflictException('Versi sudah berubah atau belum final.');
    return this.detail(id);
  }
}
