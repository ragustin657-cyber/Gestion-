import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { mensajeSeed } from '../src/seed/demo';
import { sembrarCompleto } from '../src/seed/demo-completo';

async function main() {
  try {
    process.loadEnvFile();
  } catch {
    /* sin .env */
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const informe = { rolesActualizados: 0 };
    const r = await sembrarCompleto(app, informe);
    console.log(mensajeSeed(r, informe.rolesActualizados));
  } finally {
    await app.close();
  }
}

void main();
