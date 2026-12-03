import { randomUUID } from 'node:crypto';
import { AuditRepo, PatientRepo, Session, SessionRepo, User, UserRepo } from './domain';

export class MemUsers implements UserRepo {
  private rows = new Map<string, User>();
  async byEmail(email: string) { return this.rows.get(email.toLowerCase()); }
  async createWithOrg(email: string, passwordHash: string) {
    const u: User = { id: randomUUID(), email: email.toLowerCase(), passwordHash, orgId: randomUUID(), role: 'ORG_ADMIN' };
    this.rows.set(u.email, u); return u;
  }
}
export class MemPatients implements PatientRepo {
  private items: { orgId: string; id: string; code: string }[] = [];
  add(orgId: string, id: string) { this.items.push({ orgId, id, code: id.slice(0, 8) }); }
  async inOrg(orgId: string, id: string) { return this.items.some((p) => p.orgId === orgId && p.id === id); }
  async create(orgId: string, code: string) {
    if (this.items.some((p) => p.orgId === orgId && p.code === code)) return null;
    const id = randomUUID(); this.items.push({ orgId, id, code }); return { id };
  }
  async list(orgId: string) { return this.items.filter((p) => p.orgId === orgId).map((p) => ({ id: p.id, pseudonymCode: p.code })); }
}
export class MemSessions implements SessionRepo {
  rows: Session[] = [];
  async add(s: Omit<Session, 'id'>) { const r = { ...s, id: randomUUID() } as Session; this.rows.push(r); return r; }
}
export class MemAudit implements AuditRepo {
  rows: Record<string, unknown>[] = [];
  async log(e: Record<string, unknown>) { this.rows.push({ ...e, at: new Date() }); }
}
