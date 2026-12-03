import { BadRequestException, Body, Controller, ForbiddenException, Inject, Injectable, NotFoundException, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { JwtGuard } from './auth';
import { Actor, AuditRepo, PatientRepo, Role, SessionRepo } from './domain';

// Só métricas agregadas: nunca frames, landmarks ou vídeo (.strict() rejeita campos extras).
export const NewSessionSchema = z.object({
  patientId: z.string().uuid(), exerciseId: z.string().uuid().optional(), algorithmVersion: z.string().min(1).max(50), poseModel: z.string().min(1).max(100),
  startedAt: z.coerce.date(), endedAt: z.coerce.date(),
  repetitions: z.number().int().min(0).max(10000),
  minAngleDeg: z.number().min(0).max(180).nullable(), maxAngleDeg: z.number().min(0).max(180).nullable(),
  meanConfidence: z.number().min(0).max(1).nullable(), trackingLossCount: z.number().int().min(0),
  config: z.record(z.string(), z.unknown()),
}).strict()
  .refine((d) => d.endedAt >= d.startedAt, { message: 'endedAt anterior a startedAt' })
  .refine((d) => d.minAngleDeg === null || d.maxAngleDeg === null || d.maxAngleDeg >= d.minAngleDeg, { message: 'maxAngleDeg menor que minAngleDeg' });

const CAN_RECORD: Role[] = ['ORG_ADMIN', 'PHYSIO'];

@Injectable()
export class SessionsService {
  constructor(@Inject('PATIENTS') private patients: PatientRepo, @Inject('SESSIONS') private sessions: SessionRepo, @Inject('AUDIT') private audit: AuditRepo) {}

  async create(actor: Actor, body: unknown) {
    if (!CAN_RECORD.includes(actor.role)) throw new ForbiddenException();
    const p = NewSessionSchema.safeParse(body);
    if (!p.success) throw new BadRequestException(p.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
    // Isolamento: o paciente precisa pertencer à organização do token (a resposta é a mesma se não existir).
    if (!(await this.patients.inOrg(actor.orgId, p.data.patientId))) throw new NotFoundException('Paciente não encontrado');
    const s = await this.sessions.add({ ...p.data, orgId: actor.orgId, conductedById: actor.userId, reviewStatus: 'PENDING' });
    await this.audit.log({ orgId: actor.orgId, actorId: actor.userId, action: 'session.create', entity: 'MotionSession', entityId: s.id });
    return { id: s.id, reviewStatus: s.reviewStatus };
  }
}

@Controller('sessions')
@UseGuards(JwtGuard)
export class SessionsController {
  constructor(@Inject(SessionsService) private svc: SessionsService) {}
  @Post() create(@Req() req: { actor: Actor }, @Body() body: unknown) { return this.svc.create(req.actor, body); }
}
