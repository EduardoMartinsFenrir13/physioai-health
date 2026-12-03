import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AuthService } from '../src/auth';
import { MemAudit, MemPatients, MemSessions, MemUsers } from '../src/memory';
import { SessionsService } from '../src/sessions';
import { PatientsService } from '../src/patients';

const secret = new TextEncoder().encode('x'.repeat(32));
const reg = { email: 'fisio@example.com', password: 'senha-bem-longa-123', orgName: 'Clínica Teste', region: 'BR' };
const setup = () => {
  const patients = new MemPatients(), sessions = new MemSessions(), audit = new MemAudit();
  return { auth: new AuthService(new MemUsers(), secret), svc: new SessionsService(patients, sessions, audit), patients, sessions, audit };
};
const body = (patientId: string, over = {}) => ({ patientId, algorithmVersion: '0.1.0', poseModel: 'pose_landmarker_lite/float16/1', startedAt: '2026-11-29T10:00:00Z', endedAt: '2026-11-29T10:02:00Z',
  repetitions: 8, minAngleDeg: 45, maxAngleDeg: 168, meanConfidence: 0.9, trackingLossCount: 1, config: { flexedBelow: 70 }, ...over });

describe('AuthService', () => {
  it('registra, faz login e emite token com papel e organização', async () => {
    const { auth } = setup(); const r = await auth.register(reg);
    const { token } = await auth.login({ email: reg.email, password: reg.password });
    expect(await auth.verify(token)).toEqual({ userId: r.userId, orgId: r.orgId, role: 'ORG_ADMIN' });
  });
  it('senha curta é rejeitada', async () => { await expect(setup().auth.register({ ...reg, password: 'curta' })).rejects.toThrow(); });
  it('credenciais erradas dão a mesma mensagem genérica', async () => {
    const { auth } = setup(); await auth.register(reg);
    await expect(auth.login({ email: reg.email, password: 'errada' })).rejects.toThrow('Credenciais inválidas');
    await expect(auth.login({ email: 'nao@existe.com', password: 'errada' })).rejects.toThrow('Credenciais inválidas');
  });
  it('bloqueia após 5 falhas, mesmo com a senha certa, e libera depois', async () => {
    const { auth } = setup(); await auth.register(reg); const t = 1_000_000;
    for (let i = 0; i < 5; i++) await expect(auth.login({ email: reg.email, password: 'x' }, t)).rejects.toThrow();
    await expect(auth.login({ email: reg.email, password: reg.password }, t + 1000)).rejects.toThrow('Muitas tentativas');
    expect((await auth.login({ email: reg.email, password: reg.password }, t + 16 * 60_000)).token).toBeTruthy();
  });
  it('rejeita token adulterado', async () => {
    const { auth } = setup(); await auth.register(reg);
    const { token } = await auth.login({ email: reg.email, password: reg.password });
    await expect(auth.verify(token.slice(0, -2) + 'xx')).rejects.toThrow();
  });
});

describe('SessionsService', () => {
  const actor = (role: 'PHYSIO' | 'PATIENT', orgId: string) => ({ userId: randomUUID(), orgId, role });
  it('fisioterapeuta registra sessão (status PENDING) e gera auditoria', async () => {
    const { svc, patients, sessions, audit } = setup(); const org = randomUUID(), pid = randomUUID(); patients.add(org, pid);
    const r = await svc.create(actor('PHYSIO', org), body(pid));
    expect(r.reviewStatus).toBe('PENDING'); expect(sessions.rows).toHaveLength(1); expect(audit.rows[0]).toMatchObject({ action: 'session.create', orgId: org });
  });
  it('paciente não pode registrar sessão', async () => {
    const { svc, patients } = setup(); const org = randomUUID(), pid = randomUUID(); patients.add(org, pid);
    await expect(svc.create(actor('PATIENT', org), body(pid))).rejects.toThrow();
  });
  it('não aceita paciente de outra organização', async () => {
    const { svc, patients, sessions } = setup(); const pid = randomUUID(); patients.add(randomUUID(), pid);
    await expect(svc.create(actor('PHYSIO', randomUUID()), body(pid))).rejects.toThrow('Paciente não encontrado');
    expect(sessions.rows).toHaveLength(0);
  });
  it.each([
    ['ângulo > 180', { maxAngleDeg: 200 }], ['confiança > 1', { meanConfidence: 1.5 }], ['repetições negativas', { repetitions: -1 }],
    ['fim antes do início', { endedAt: '2026-11-29T09:00:00Z' }], ['max < min', { minAngleDeg: 120, maxAngleDeg: 50 }],
    ['campo extra (ex.: vídeo)', { videoBase64: 'AAAA' }],
  ])('rejeita %s', async (_n, over) => {
    const { svc, patients } = setup(); const org = randomUUID(), pid = randomUUID(); patients.add(org, pid);
    await expect(svc.create(actor('PHYSIO', org), body(pid, over))).rejects.toThrow();
  });
});

describe('PatientsService', () => {
  const mk = () => { const patients = new MemPatients(), audit = new MemAudit(); return { svc: new PatientsService(patients, audit), patients, audit }; };
  const as = (role: 'PHYSIO' | 'PATIENT', orgId: string) => ({ userId: randomUUID(), orgId, role });
  it('fisioterapeuta cadastra paciente por código pseudônimo e gera auditoria', async () => {
    const { svc, patients, audit } = mk(); const org = randomUUID();
    const r = await svc.create(as('PHYSIO', org), { pseudonymCode: 'P-0001' });
    expect(await patients.inOrg(org, r.id)).toBe(true); expect(audit.rows[0]).toMatchObject({ action: 'patient.create' });
  });
  it('paciente não pode cadastrar', async () => { await expect(mk().svc.create(as('PATIENT', randomUUID()), { pseudonymCode: 'P-0001' })).rejects.toThrow(); });
  it('código repetido na mesma organização é recusado; em outra organização é aceito', async () => {
    const { svc } = mk(); const a = randomUUID();
    await svc.create(as('PHYSIO', a), { pseudonymCode: 'P-0001' });
    await expect(svc.create(as('PHYSIO', a), { pseudonymCode: 'P-0001' })).rejects.toThrow();
    await expect(svc.create(as('PHYSIO', randomUUID()), { pseudonymCode: 'P-0001' })).resolves.toBeTruthy();
  });
  it.each(['ab', 'Maria da Silva', '123.456.789-00', 'a'.repeat(41)])('rejeita código inválido (%s)', async (c) => {
    await expect(mk().svc.create(as('PHYSIO', randomUUID()), { pseudonymCode: c })).rejects.toThrow();
  });
  it('lista só os pacientes da própria organização e barra o papel paciente', async () => {
    const { svc } = mk(); const a = randomUUID(), b = randomUUID();
    await svc.create(as('PHYSIO', a), { pseudonymCode: 'A-001' }); await svc.create(as('PHYSIO', b), { pseudonymCode: 'B-001' });
    expect((await svc.list(as('PHYSIO', a))).map((p) => p.pseudonymCode)).toEqual(['A-001']);
    await expect(svc.list(as('PATIENT', a))).rejects.toThrow();
  });
});
