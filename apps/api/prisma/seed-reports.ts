import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedWorkReports } from './demo-work-reports';

const db = new PrismaClient();
db.$transaction(seedWorkReports)
  .then(({ number, created }) =>
    console.log('PO', number, created ? 'dibuat' : 'sudah ada, dilewati'),
  )
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
