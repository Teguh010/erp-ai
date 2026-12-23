import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedCustomerPO } from './demo-po';
const db = new PrismaClient();
db.$transaction(seedCustomerPO)
  .then((id) => console.log('PO 60', id))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
