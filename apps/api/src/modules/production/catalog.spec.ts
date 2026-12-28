import { catalog, example, key, recipe, supplies } from '../../../prisma/catalog-data';
import { calculate, flowIssue } from './stage-cost';

describe('Katalog latihan', () => {
  it('uses all PO 54 sale lines and merges product aliases', () => {
    expect(catalog.filter((entry) => entry.source)).toHaveLength(12);
    const names = new Set(catalog.map((entry) => key(entry.name)));
    expect(names.size).toBe(17);
    expect(names.has(key('Kentang Matang'))).toBe(false);
    expect(key('Krupuk Tempe')).toBe(key('Kerupuk Tempe'));
    expect(key('Kerupuk Rambak')).toBe(key('Kerupuk Bawang Rambak'));
    expect(key('Kerupuk Bawang Palembang')).toBe(key('Kerupuk Palembang Bawang'));
    expect(key('Sambel Bawang')).toBe(key('Sambal Bawang'));
  });
  it.each(catalog)('has valid carton, BOM and staged costs for $name', (entry) => {
    const c = entry.carton;
    expect(c.grossKg).toBeCloseTo((c.grams * c.packs) / 1000 + c.packagingKg);
    expect(c.price).toBeGreaterThan(0);
    if (entry.source) expect(c.price * entry.source.packs).toBe(entry.source.invoice);
    const parts = Object.entries(recipe(entry));
    expect(parts.length).toBeGreaterThan(1);
    for (const [name, qty] of parts) {
      expect(supplies.get(key(name))?.price).toBeGreaterThan(0);
      expect(Number.isInteger(qty) && qty > 0).toBe(true);
    }
    const { flow, packs } = example(entry);
    expect(flowIssue(flow)).toEqual('');
    expect(packs).toBe(c.packs * 10);
    expect(calculate(flow).perCarton).toBeGreaterThan(0);
  });
});
