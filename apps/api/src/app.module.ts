import { Logger, Module } from '@nestjs/common';
import { AuthController, AuthService, JwtGuard } from './auth';
import { MemAudit, MemPatients, MemSessions, MemUsers } from './memory';
import { PatientsController, PatientsService } from './patients';
import { SessionsController, SessionsService } from './sessions';

// Com DATABASE_URL usa PostgreSQL (Prisma); sem ela, usa memória (dados somem ao reiniciar).
const usePg = !!process.env.DATABASE_URL;
let client: unknown;
const db = () => (client ??= new (require('@prisma/client').PrismaClient)());
const repos = () => (usePg ? require('./prisma-repos') : undefined);
if (!usePg) new Logger('Storage').warn('DATABASE_URL ausente: usando memória. Os dados NÃO serão salvos.');

@Module({
  controllers: [AuthController, PatientsController, SessionsController],
  providers: [
    { provide: 'USERS', useFactory: () => (usePg ? new (repos().PrismaUsers)(db()) : new MemUsers()) },
    { provide: 'PATIENTS', useFactory: () => (usePg ? new (repos().PrismaPatients)(db()) : new MemPatients()) },
    { provide: 'SESSIONS', useFactory: () => (usePg ? new (repos().PrismaSessions)(db()) : new MemSessions()) },
    { provide: 'AUDIT', useFactory: () => (usePg ? new (repos().PrismaAudit)(db()) : new MemAudit()) },
    { provide: 'JWT_SECRET', useFactory: () => {
      const s = process.env.JWT_SECRET;
      if (!s || s.length < 32) throw new Error('JWT_SECRET com 32+ caracteres é obrigatório');
      return new TextEncoder().encode(s);
    } },
    AuthService, PatientsService, SessionsService, JwtGuard,
  ],
})
export class AppModule {}
