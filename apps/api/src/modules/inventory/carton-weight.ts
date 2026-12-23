import { BadRequestException } from '@nestjs/common';
import type { CartonDto } from './dto/inventory.dto';

export function applyCartonWeight(carton: CartonDto, measuredGrossKg?: number) {
  const net = (carton.grams * carton.packs) / 1000;
  // Old snapshots may only have a recorded gross weight.
  const gross =
    measuredGrossKg ??
    (carton.packagingKg == null
      ? carton.grossKg
      : Number((net + carton.packagingKg).toFixed(9)));
  if (gross == null) return;
  if (gross + 1e-9 < net)
    throw new BadRequestException('Berat kotor kurang dari berat bersih.');
  if (gross < 0.001 || gross > 1000000)
    throw new BadRequestException('Berat kotor di luar batas per karton.');
  carton.grossKg = gross;
}
