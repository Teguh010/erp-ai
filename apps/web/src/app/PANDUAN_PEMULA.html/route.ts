import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const dynamic = 'force-static';

export async function GET() {
  const guide = await readFile(resolve(process.cwd(), '../../docs/PANDUAN_PEMULA.html'), 'utf8');
  return new Response(guide, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
