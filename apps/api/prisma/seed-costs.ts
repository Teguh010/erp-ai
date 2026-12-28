import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedCosts } from './demo-costs';
const db = new PrismaClient();
db.$transaction((tx) => seedCosts(tx, process.argv.includes('--rates-only')), { timeout: 30000 })
  .then(() => console.log('Seed biaya selesai'))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
