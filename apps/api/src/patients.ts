import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, Injectable, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtGuard } from './auth';
import { Actor, AuditRepo, PatientRepo, Role } from './domain';

// Só um código pseudônimo: nome, CPF e outros identificadores NÃO entram nesta etapa (a regex os barra).
const NewPatientSchema = z.object({ pseudonymCode: z.string().regex(/^[A-Za-z0-9_-]{3,40}$/, 'use apenas letras, números, _ e - (3 a 40), sem nome ou documento') }).strict();
const CAN_REGISTER: Role[] = ['ORG_ADMIN', 'PHYSIO'];

@Injectable()
export class PatientsService {
  constructor(@Inject('PATIENTS') private patients: PatientRepo, @Inject('AUDIT') private audit: AuditRepo) {}
  async create(actor: Actor, body: unknown) {
    if (!CAN_REGISTER.includes(actor.role)) throw new ForbiddenException();
    const p = NewPatientSchema.safeParse(body);
    if (!p.success) throw new BadRequestException(p.error.issues.map((i) => i.message));
    const r = await this.patients.create(actor.orgId, p.data.pseudonymCode);
    if (!r) throw new ConflictException('Código já utilizado nesta organização');
    await this.audit.log({ orgId: actor.orgId, actorId: actor.userId, action: 'patient.create', entity: 'Patient', entityId: r.id });
    return { id: r.id };
  }
  async list(actor: Actor) {
    if (!CAN_REGISTER.includes(actor.role)) throw new ForbiddenException();
    return this.patients.list(actor.orgId); // sempre filtrado pela organização do token
  }
}

@Controller('patients')
@UseGuards(JwtGuard)
export class PatientsController {
  constructor(@Inject(PatientsService) private svc: PatientsService) {}
  @Get() list(@Req() req: { actor: Actor }) { return this.svc.list(req.actor); }
  @Post() create(@Req() req: { actor: Actor }, @Body() body: unknown) { return this.svc.create(req.actor, body); }
}
