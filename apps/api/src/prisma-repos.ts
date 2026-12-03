// ADAPTADORES PostgreSQL (Prisma). NÃO TESTADOS: o ambiente do assistente não consegue gerar o cliente Prisma.
// Depois de `npm run db:generate`, troque `Db` pelo tipo PrismaClient gerado e rode `npm run typecheck`.
// O isolamento por organização é feito aqui, no código (organizationId em toda consulta). RLS ainda NÃO está ativo.
import { AuditRepo, PatientRepo, Session, SessionRepo, User, UserRepo } from './domain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = any;

export class PrismaUsers implements UserRepo {
  constructor(private db: Db) {}
  async byEmail(email: string): Promise<User | undefined> {
    const u = await this.db.user.findUnique({ where: { email: email.toLowerCase() }, include: { memberships: { take: 1 } } });
    const m = u?.memberships[0];
    return u && m ? { id: u.id, email: u.email, passwordHash: u.passwordHash, orgId: m.organizationId, role: m.role } : undefined;
  }
  async createWithOrg(email: string, passwordHash: string, orgName: string, region: 'BR' | 'US'): Promise<User> {
    return this.db.$transaction(async (tx: Db) => {
      const org = await tx.organization.create({ data: { name: orgName, region } });
      const u = await tx.user.create({ data: { email: email.toLowerCase(), passwordHash } });
      await tx.membership.create({ data: { organizationId: org.id, userId: u.id, role: 'ORG_ADMIN' } });
      return { id: u.id, email: u.email, passwordHash, orgId: org.id, role: 'ORG_ADMIN' as const };
    });
  }
}

export class PrismaPatients implements PatientRepo {
  constructor(private db: Db) {}
  async inOrg(orgId: string, patientId: string) {
    return (await this.db.patient.count({ where: { id: patientId, organizationId: orgId, archivedAt: null } })) > 0;
  }
  async list(orgId: string) {
    return this.db.patient.findMany({ where: { organizationId: orgId, archivedAt: null }, select: { id: true, pseudonymCode: true }, orderBy: { createdAt: 'desc' }, take: 200 });
  }
  async create(orgId: string, pseudonymCode: string) {
    try {
      const p = await this.db.patient.create({ data: { organizationId: orgId, pseudonymCode } });
      return { id: p.id as string };
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return null; // violação de unicidade (organizationId, pseudonymCode)
      throw e;
    }
  }
}

export class PrismaSessions implements SessionRepo {
  constructor(private db: Db) {}
  async add(s: Omit<Session, 'id'>): Promise<Session> {
    const d = s as Record<string, any>;
    const m = await this.db.membership.findUnique({ where: { organizationId_userId: { organizationId: d.orgId, userId: d.conductedById } } });
    if (!m) throw new Error('Vínculo do usuário com a organização não encontrado');
    const alg = await this.db.algorithmVersion.upsert({ where: { semver: d.algorithmVersion }, update: {}, create: { semver: d.algorithmVersion, poseModel: d.poseModel } });
    const r = await this.db.motionSession.create({ data: {
      organizationId: d.orgId, patientId: d.patientId, exerciseId: d.exerciseId ?? null, conductedById: m.id, algorithmVersionId: alg.id,
      configJson: d.config, startedAt: d.startedAt, endedAt: d.endedAt, repetitions: d.repetitions, minAngleDeg: d.minAngleDeg,
      maxAngleDeg: d.maxAngleDeg, meanConfidence: d.meanConfidence, trackingLossCount: d.trackingLossCount,
    } });
    return { ...s, id: r.id as string } as Session;
  }
}

export class PrismaAudit implements AuditRepo {
  constructor(private db: Db) {}
  async log(e: { orgId: string; actorId: string; action: string; entity: string; entityId?: string }) {
    await this.db.auditLog.create({ data: { organizationId: e.orgId, actorId: e.actorId, action: e.action, entity: e.entity, entityId: e.entityId ?? null } });
  }
}
