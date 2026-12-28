import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Request,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import {
  IsString,
  IsBoolean,
  MaxLength,
  IsOptional,
  IsArray,
  ArrayMaxSize,
  ValidateNested,
  IsInt,
  IsIn,
  IsNumber,
  Min,
  Max,
  Matches,
  IsDateString,
} from 'class-validator';
import { CustomerPO, Prisma, PriceChange } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedRequest } from '../../common/interfaces';
import { PrismaService } from '../../database/prisma.service';
import type { OrderData } from '../sales/customer-po.controller';

class Rate {
  @IsOptional() @IsString() id?: string;
  @IsInt() @Min(0) revision: number;
  @Matches(/\S/) @MaxLength(120) name: string;
  @Matches(/\S/) @MaxLength(50) unit: string;
  @IsIn(['pack', 'carton', 'male', 'female', 'manual']) basis: string;
  @IsNumber() @Min(0) @Max(1e12) price: number;
  @IsBoolean() active: boolean;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
class Component {
  @IsOptional() @IsIn(['material', 'packaging', 'labor', 'other']) group?: string;
  @IsOptional() @IsString() @MaxLength(80) origin?: string;
  @IsString() @MaxLength(250) name: string;
  @IsString() @MaxLength(50) unit: string;
  @IsNumber() @Min(0) @Max(1e12) price: number;
  @IsNumber() @Min(0) @Max(1e12) qty: number;
  @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) date: string;
  @IsString() @MaxLength(250) source: string;
}
class Item {
  @IsOptional() @IsString() @MaxLength(191) lineId?: string;
  @Matches(/\S/) @MaxLength(191) name: string;
  @IsBoolean() internal: boolean;
  @Matches(/\S/) @MaxLength(50) unit: string;
  @IsNumber() @Min(0) @Max(1e13) packs: number;
  @IsNumber() @Min(0) invoice: number;
  @IsArray()
  @ArrayMaxSize(10000)
  @ValidateNested({ each: true })
  @Type(() => Component)
  costs: Component[];
}
class Save {
  @IsOptional() @IsIn(['manual', 'auto']) method?: string;
  @IsInt() @Min(0) revision: number;
  @IsInt() @Min(1) version: number;
  @IsInt() @Min(1) poRevision: number;
  @IsIn(['save', 'final', 'revise']) action: string;
  @IsArray() @ArrayMaxSize(600) @ValidateNested({ each: true }) @Type(() => Item) items: Item[];
}
const payload = (po: CustomerPO) => po.payload as unknown as OrderData & { customerName: string };
function header(po: CustomerPO) {
  const { customerName, date } = payload(po);
  return {
    number: po.number,
    invoiceNo: po.invoiceNo,
    poRevision: po.revision,
    customerName,
    date: date.slice(0, 10),
  };
}
const invoice = (line: OrderData['lines'][number]) =>
  line.shipped * line.carton.packs * line.carton.price;
export function validateCosts(po: CustomerPO, body: Save) {
  const sales = body.items.filter((i) => !i.internal),
    { lines } = payload(po);
  if (
    !sales.length ||
    sales.length !== lines.length ||
    lines.some(
      (l, i) =>
        sales[i].name !== l.description ||
        (sales[i].lineId && sales[i].lineId !== l.reportId) ||
        sales[i].invoice !== invoice(l) ||
        sales[i].unit !== 'pack' ||
        !Number.isInteger(sales[i].packs),
    ) ||
    body.items.some((i) => i.internal && i.invoice !== 0)
  )
    throw new BadRequestException('Produk atau invoice tidak sesuai PO.');
  if (body.action !== 'final') return;
  for (const i of body.items) {
    const message = missingCost(i);
    if (message) throw new BadRequestException(message);
  }
}
function missingCost(i: Item) {
  if (
    i.packs <= 0 ||
    !i.costs.length ||
    i.costs.some(
      (c) =>
        !c.name.trim() || !c.unit.trim() || c.qty <= 0 || c.price <= 0 || c.source.startsWith('Periksa'),
    )
  )
    return 'Lengkapi hasil, jumlah, satuan dan harga ' + i.name + ' serta periksa estimasi.';
  if (!i.internal && !i.costs.some((c) => c.name.trim().toUpperCase() === 'EMKL'))
    return 'Lengkapi EMKL untuk ' + i.name;
}
const jakarta = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' });
export function lookup(history: PriceChange[], date: string, price: number) {
  const event = history.find((h) => jakarta.format(h.changedAt) <= date);
  return event
    ? { price: event.price, source: event.source + ' · ' + jakarta.format(event.changedAt) }
    : { price, source: 'Periksa estimasi' };
}
const conflict = () =>
  new ConflictException('Versi HPP atau PO berubah. Muat ulang dan periksa data terbaru.');
@Controller('production/costs')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('SUPER_ADMIN')
export class CostController {
  constructor(private db: PrismaService) {}
  @Get('master') async master() {
    const [rates, materials] = await Promise.all([
      this.db.costRate.findMany({ orderBy: { name: 'asc' } }),
      this.db.product.findMany({
        where: {
          deletedAt: null,
          category: { name: { in: ['Bahan Baku', 'Kemasan'] } },
        },
        select: {
          id: true,
          name: true,
          purchasePrice: true,
          unit: { select: { name: true } },
          category: { select: { name: true } },
        },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      rates,
      materials: materials.map((m) => ({
        id: m.id,
        name: m.name,
        unit: m.unit.name,
        price: m.purchasePrice,
        category: m.category.name,
      })),
    };
  }
  @Get('price/:kind/:id/:date')
  async price(@Param('kind') kind: string, @Param('id') id: string, @Param('date') date: string) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !['product', 'rate'].includes(kind))
      throw new BadRequestException('Tanggal atau jenis tidak valid.');
    const material = kind === 'product';
    const master = material
      ? await this.db.product.findUnique({
          where: { id, deletedAt: null },
          select: { purchasePrice: true },
        })
      : await this.db.costRate.findUnique({ where: { id, active: true }, select: { price: true } });
    if (!master) throw new NotFoundException();
    const last = await this.db.priceChange.findFirst({
      where: {
        ...(material ? { productId: id } : { rateId: id }),
        changedAt: { lte: new Date(date + 'T23:59:59.999+07:00') },
      },
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
    });
    return lookup(last ? [last] : [], date, 'price' in master ? master.price : master.purchasePrice);
  }
  @Post('rates') async rate(@Body() body: Rate, @Request() req: AuthenticatedRequest) {
    const { id, revision, note, ...data } = body;
    data.name = data.name.trim();
    try {
      return await this.db.$transaction(async (tx) => {
        const old = id ? await tx.costRate.findUnique({ where: { id } }) : null;
        if (id && (!old || old.revision !== revision)) throw conflict();
        const rate = id
          ? await tx.costRate.update({
              where: { id, revision },
              data: { ...data, revision: { increment: 1 } },
            })
          : await tx.costRate.create({ data });
        await tx.priceChange.create({
          data: {
            rateId: rate.id,
            previous: old?.price,
            price: data.price,
            actorId: req.user.sub,
            source: data.name + ' / ' + data.unit + (data.active ? '' : ' (nonaktif)'),
            note,
          },
        });
        return rate;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('Nama tarif sudah ada.');
      throw e;
    }
  }
  @Get('history/product/:id')
  @Roles('ADMIN', 'WAREHOUSE_MANAGER')
  productHistory(@Param('id') productId: string) {
    return this.history({ productId });
  }
  @Get('history/rate/:id') rateHistory(@Param('id') rateId: string) {
    return this.history({ rateId });
  }
  private async history(where: Prisma.PriceChangeWhereInput) {
    const rows = await this.db.priceChange.findMany({
      where,
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
    });
    const users = await this.db.user.findMany({
      where: { id: { in: rows.map((r) => r.actorId || '') } },
      select: { id: true, fullName: true },
    });
    return rows.map((r) => ({
      ...r,
      actor: users.find((u) => u.id === r.actorId)?.fullName || 'Sistem',
    }));
  }
  @Get() async list() {
    const pos = await this.db.customerPO.findMany({ orderBy: { updatedAt: 'desc' } });
    const saved = await this.db.poCost.findMany({
      select: { poId: true, version: true, finalized: true, snapshot: true },
      distinct: ['poId'],
      orderBy: { version: 'desc' },
    });
    const summaries = new Map(
      saved.map(({ snapshot, ...meta }) => {
        const { items, method } = snapshot as unknown as Save;
        const sales = items.filter((i) => !i.internal);
        return [
          meta.poId,
          {
            ...meta,
            method,
            complete: sales.filter((i) => !missingCost(i)).length,
            count: sales.length,
          },
        ];
      }),
    );
    return pos.map((po) => ({
      ...header(po),
      id: po.id,
      products: payload(po).lines.map((l) => l.description),
      latest: summaries.get(po.id),
    }));
  }
  @Get(':id') async detail(@Param('id') poId: string, @Query('method') method?: string) {
    const po = await this.db.customerPO.findUnique({ where: { id: poId } });
    if (!po) throw new NotFoundException();
    const versions = await this.db.poCost.findMany({ where: { poId }, orderBy: { version: 'desc' } });
    return {
      versions,
      poRevision: po.revision,
      preview: versions.length ? null : await this.preview(poId, method),
    };
  }
  @Get(':id/preview') async preview(@Param('id') id: string, @Query('method') method = 'auto') {
    const po = await this.db.customerPO.findUnique({ where: { id } });
    if (!po) throw new NotFoundException();
    if (method === 'manual')
      return {
        ...header(po),
        method,
        items: payload(po).lines.map((l) => ({
          lineId: l.reportId,
          name: l.description,
          invoice: invoice(l),
          internal: false,
          packs: 0,
          unit: 'pack',
          costs: [] as Component[],
        })),
      };
    if (method !== 'auto') throw new BadRequestException('Metode HPP tidak dikenal.');
    const { materials, rates } = await this.master();
    const events = await this.db.priceChange.findMany({
      where: {
        OR: [
          { productId: { in: materials.map((m) => m.id) } },
          { rateId: { in: rates.map((r) => r.id) } },
        ],
      },
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
    });
    const history = new Map<string, PriceChange[]>();
    for (const event of events) {
      const key = event.productId || event.rateId;
      if (!key) continue;
      if (!history.has(key)) history.set(key, []);
      history.get(key)!.push(event);
    }
    const bom = await this.db.bOMItem.findMany({
      where: { bom: { productId: { in: payload(po).lines.map((l) => l.productId || '') } } },
      include: { bom: true },
    });
    const head = header(po);
    const items = payload(po).lines.map((l) => {
      const costs: Component[] = [],
        packs = l.actual * l.carton.packs;
      const prod = l.reports?.production?.rows || [],
        packing = l.reports?.packing || [];
      function add(
        name: string,
        unit: string,
        qty: number,
        date: string,
        group: string,
        origin: string,
        master?: { id: string; price: number },
      ) {
        if (!qty) return;
        const value = master
          ? lookup(history.get(master.id) ?? [], date, master.price)
          : { price: 0, source: 'Periksa bahan' };
        costs.push({ name, unit, qty, date, group, origin, ...value });
      }
      for (const row of prod) {
        for (const m of [
          ...row.materials.map((m) => ({ ...m, unit: 'kg' })),
          { unit: 'Liter', name: 'Minyak Goreng', used: row.oil },
        ]) {
          const unit = m.unit;
          const match = materials.filter(
            (x) =>
              x.name.toLowerCase() === m.name.toLowerCase() &&
              x.unit.toLowerCase().replace(/^l$/, 'liter') === unit.toLowerCase(),
          );
          add(
            m.name,
            unit,
            m.used,
            row.date,
            'material',
            'Laporan produksi',
            match.length === 1 ? match[0] : undefined,
          );
        }
      }
      for (const r of rates.filter((r) => r.active && ['male', 'female'].includes(r.basis))) {
        for (const row of prod)
          add(
            r.name,
            r.unit,
            r.basis === 'male' ? row.male : row.female,
            row.date,
            'labor',
            'Laporan produksi',
            r,
          );
      }
      for (const row of packing.length ? packing : [{ cartons: l.actual, date: head.date }]) {
        for (const r of rates.filter((r) => r.active && ['carton', 'pack'].includes(r.basis)))
          add(
            r.name,
            r.unit,
            row.cartons * (r.basis === 'pack' ? l.carton.packs : 1),
            row.date,
            /tenaga/i.test(r.name) ? 'labor' : 'other',
            packing.length ? 'Laporan packing' : 'Hasil PO',
            r,
          );
        for (const b of bom.filter((b) => b.bom.productId === l.productId)) {
          const m = materials.find((m) => m.id === b.materialId && m.category === 'Kemasan');
          if (m) add(m.name, m.unit, row.cartons * b.quantity, row.date, 'packaging', 'BOM × karton', m);
        }
      }
      if (!prod.length)
        costs.unshift({
          name: 'Bahan produksi',
          group: 'material',
          qty: 0,
          unit: 'kg',
          price: 0,
          date: head.date,
          source: 'Periksa bahan',
        });
      return {
        lineId: l.reportId,
        name: l.description,
        packs,
        unit: 'pack',
        invoice: invoice(l),
        internal: false,
        costs,
      };
    });
    return { ...head, method, items };
  }
  @Post(':id') async save(
    @Param('id') poId: string,
    @Body() body: Save,
    @Request() req: AuthenticatedRequest,
  ) {
    const { version, revision, action } = body,
      actorId = req.user.sub;
    try {
      return await this.db.$transaction(
        async (tx) => {
          const po = await tx.customerPO.findUnique({ where: { id: poId } });
          const latest = await tx.poCost.findFirst({ where: { poId }, orderBy: { version: 'desc' } });
          if (!po || version !== (latest?.version ?? 1) || revision !== (latest?.revision ?? 0))
            throw conflict();
          if (action === 'revise' && latest?.finalized)
            return tx.poCost.create({
              data: {
                poId,
                version: version + 1,
                actorId,
                snapshot: latest.snapshot as Prisma.InputJsonValue,
              },
            });
          if (latest?.finalized || action === 'revise' || po.revision !== body.poRevision)
            throw conflict();
          validateCosts(po, body);
          const data = {
            actorId,
            finalized: action === 'final',
            snapshot: JSON.parse(
              JSON.stringify({ ...header(po), method: body.method, items: body.items }),
            ),
          };
          if (!latest) return tx.poCost.create({ data: { poId, version, ...data } });
          return tx.poCost.update({
            where: { id: latest.id, revision, finalized: false },
            data: { ...data, revision: { increment: 1 } },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2025', 'P2034'].includes(e.code)
      )
        throw conflict();
      throw e;
    }
  }
}
