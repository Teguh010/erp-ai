import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { syncCatalog } from './demo-catalog';
const db = new PrismaClient();
syncCatalog(db)
  .then((stats) => console.log('Sinkronisasi katalog simulasi selesai', stats))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
