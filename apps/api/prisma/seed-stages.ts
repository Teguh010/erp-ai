import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedStages } from './demo-stages';
const db = new PrismaClient();
db.$transaction(seedStages)
  .then((message) => console.log(message))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
