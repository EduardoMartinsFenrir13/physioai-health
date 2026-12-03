export type Role = 'ORG_ADMIN' | 'PHYSIO' | 'PATIENT' | 'RESEARCHER';
export type Actor = { userId: string; orgId: string; role: Role };
export type User = { id: string; email: string; passwordHash: string; orgId: string; role: Role };
export type Session = { id: string; orgId: string; conductedById: string; reviewStatus: 'PENDING' } & Record<string, unknown>;

// Portas (interfaces): hoje há implementação em memória; o adaptador Prisma/PostgreSQL ainda NÃO foi escrito.
export interface UserRepo {
  byEmail(email: string): Promise<User | undefined>;
  createWithOrg(email: string, passwordHash: string, orgName: string, region: 'BR' | 'US'): Promise<User>;
}
export interface PatientRepo {
  inOrg(orgId: string, patientId: string): Promise<boolean>;
  /** Retorna null se o código já existir na organização. */
  create(orgId: string, pseudonymCode: string): Promise<{ id: string } | null>;
  list(orgId: string): Promise<{ id: string; pseudonymCode: string }[]>;
}
export interface SessionRepo { add(s: Omit<Session, 'id'>): Promise<Session>; }
export interface AuditRepo { log(e: { orgId: string; actorId: string; action: string; entity: string; entityId?: string }): Promise<void>; }
