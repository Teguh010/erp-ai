import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedDailyHpp } from './demo-daily-hpp';

const db = new PrismaClient();
db.$transaction((tx) => seedDailyHpp(tx))
  .then(({ count }) => console.log('Order demo HPP baru:', count))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
