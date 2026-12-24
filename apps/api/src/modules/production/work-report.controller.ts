import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../database/prisma.service';
import type { OrderData } from '../sales/customer-po.controller';

class Daily {
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d\d-\d\d$/) date: string;
}
class Packing extends Daily {
  @IsInt() @Min(0) @Max(100000) tp: number;
  @IsInt() @Min(0) @Max(100000) prs: number;
  @IsInt() @Min(0) @Max(100000) tc: number;
  @IsInt() @Min(0) @Max(100000) tk: number;
  @IsNumber() @Min(0.01) @Max(24) hours: number;
  @IsInt() @Min(0) @Max(10000000) cartons: number;
  @IsNumber() @Min(0) @Max(10000000) crumbs: number;
}
class Ingredient {
  @Matches(/\S/) @MaxLength(191) name: string;
  @IsNumber() @Min(0) @Max(10000000) received: number;
  @IsNumber() @Min(0) @Max(10000000) used: number;
}
class Production extends Daily {
  @Matches(/\S/) @MaxLength(191) activity: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) start: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) end: string;
  @IsInt() @Min(0) @Max(100000) male: number;
  @IsInt() @Min(0) @Max(100000) female: number;
  @IsNumber() @Min(0) @Max(10000000) oil: number;
  @IsNumber() @Min(0) @Max(10000000) output: number;
  @IsNumber() @Min(0) @Max(10000000) waste: number;
  @IsString() @MaxLength(500) notes: string;
  @IsString() @MaxLength(500) issues: string;
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => Ingredient)
  materials: Ingredient[];
}
class Change {
  @IsInt() @Min(0) revision: number;
  @IsInt() @Min(0) line: number;
}
export class PackingChange extends Change {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => Packing)
  rows: Packing[];
}
export class ProductionChange extends Change {
  @Matches(/\S/) @MaxLength(150) supervisor: string;
  @IsNumber() @Min(0) @Max(10000000) target: number;
  @IsIn(['frying', 'processing']) process: string;
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => Production)
  rows: Production[];
}

export type Reports = {
  packing?: Packing[];
  production?: Pick<
    ProductionChange,
    'supervisor' | 'process' | 'target' | 'rows'
  >;
};
type Line = OrderData['lines'][number];

export function applyReport(
  line: Line,
  change: PackingChange | ProductionChange,
) {
  const reports = line.reports ?? {};
  if ('process' in change) {
    const { process, supervisor, target, rows } = change;
    if (
      reports.production?.rows.length &&
      rows.length &&
      process !== reports.production.process
    )
      throw new BadRequestException(
        'Hapus catatan produksi sebelum mengganti jenis proses.',
      );
    if (process === 'processing' && !Number.isInteger(target))
      throw new BadRequestException('Target botol harus bilangan bulat.');
    for (const row of rows) {
      if (!row.male && !row.female)
        throw new BadRequestException('Isi jumlah pekerja.');
      if (
        !row.materials.length ||
        (process === 'frying' && row.materials.length !== 1)
      )
        throw new BadRequestException('Periksa daftar bahan.');
      if (process === 'processing' && !Number.isInteger(row.output))
        throw new BadRequestException('Hasil botol harus bilangan bulat.');
    }
    if (rows.length) reports.production = { process, supervisor, target, rows };
    else delete reports.production;
  } else {
    const total = change.rows.reduce((sum, r) => sum + r.cartons, 0);
    if (
      total > 10000000 ||
      change.rows.some((r) => !(r.tp + r.prs + r.tc + r.tk))
    )
      throw new BadRequestException(
        'Periksa total karton dan jumlah tenaga packing.',
      );
    reports.packing = change.rows;
    line.actual = total;
  }
  line.reportId ??= randomUUID();
  line.reports = reports;
}

@Controller('production/work-reports')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('SUPER_ADMIN', 'ADMIN', 'PRODUCTION_MANAGER')
export class WorkReportController {
  constructor(private db: PrismaService) {}
  @Get()
  list() {
    return this.db.customerPO.findMany({
      select: { id: true, number: true, finalized: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const order = await this.db.customerPO.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('PO tidak ditemukan');
    const { lines } = order.payload as unknown as OrderData;
    const ids = lines.flatMap((l) => (l.productId ? [l.productId] : []));
    const products = await this.db.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, productionProcess: true },
    });
    const processes = new Map(products.map((p) => [p.id, p.productionProcess]));
    // Only operational fields are needed here. Invoice prices and signatures stay private.
    return {
      id,
      revision: order.revision,
      finalized: order.finalized,
      number: order.number,
      lines: lines.map((l) => ({
        description: l.description,
        ordered: l.ordered,
        actual: l.actual,
        grams: l.carton.grams,
        packs: l.carton.packs,
        code: l.carton.code,
        expiry: l.expiry,
        process: l.productId ? processes.get(l.productId) : null,
        reports: l.reports,
      })),
    };
  }

  @Put(':id/packing')
  packing(@Param('id') id: string, @Body() dto: PackingChange) {
    return this.save(id, dto);
  }
  @Put(':id/production')
  production(@Param('id') id: string, @Body() dto: ProductionChange) {
    return this.save(id, dto);
  }

  private async save(id: string, change: PackingChange | ProductionChange) {
    const order = await this.db.customerPO.findUnique({ where: { id } });
    const conflict = () =>
      new ConflictException('PO sudah berubah atau final. Muat ulang laporan.');
    if (!order || order.finalized || order.revision !== change.revision)
      throw conflict();
    const data = order.payload as unknown as OrderData;
    const line = data.lines[change.line];
    if (!line) throw new BadRequestException('Baris PO tidak ditemukan');
    applyReport(line, change);
    const result = await this.db.customerPO.updateMany({
      where: { id, revision: change.revision, finalized: false },
      data: {
        payload: JSON.parse(JSON.stringify(data)),
        revision: { increment: 1 },
      },
    });
    if (!result.count) throw conflict();
    return { revision: change.revision + 1 };
  }
}
