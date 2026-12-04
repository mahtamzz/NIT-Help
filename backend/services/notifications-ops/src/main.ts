import { bootstrapHybridMicroservice } from '@nit-help/microservice-common';
import { AppModule } from './app.module';

async function bootstrap() {
  await bootstrapHybridMicroservice({
    appModule: AppModule,
    serviceName: 'Notifications & Ops Service',
    serviceSlug: 'ops',
    swaggerTitle: 'NIT-Help Notifications & Ops Service API',
    swaggerDescription: 'Notifications & Ops Service (Event-Driven Notifications, Audit Logging, and Analytics)',
    httpPort: Number(process.env.OPS_PORT || process.env.PORT || 4004),
    tcpPort: Number(process.env.OPS_TCP_PORT || 4104),
  });
}

bootstrap();
