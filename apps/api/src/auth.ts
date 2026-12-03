import { CanActivate, ExecutionContext, HttpException, Inject, Injectable, UnauthorizedException, Controller, Post, Body, UseGuards, BadRequestException } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { Actor, Role, UserRepo } from './domain';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
export async function verifyPassword(pw: string, stored: string) {
  const [s, k] = stored.split(':');
  const key = await scrypt(pw, Buffer.from(s, 'hex'), 64);
  return timingSafeEqual(key, Buffer.from(k, 'hex'));
}

const RegisterSchema = z.object({ email: z.string().email(), password: z.string().min(12).max(128), orgName: z.string().min(2).max(120), region: z.enum(['BR', 'US']) });
const LoginSchema = z.object({ email: z.string().email(), password: z.string().min(1).max(128) });
const MAX_FAILS = 5, LOCK_MS = 15 * 60_000;

@Injectable()
export class AuthService {
  private fails = new Map<string, { n: number; until: number }>(); // limitador em memória (só 1 instância)
  constructor(@Inject('USERS') private users: UserRepo, @Inject('JWT_SECRET') private secret: Uint8Array) {}

  async register(body: unknown) {
    const p = RegisterSchema.safeParse(body);
    if (!p.success) throw new BadRequestException(p.error.issues.map((i) => i.message));
    if (await this.users.byEmail(p.data.email)) throw new BadRequestException('Cadastro não concluído');
    const u = await this.users.createWithOrg(p.data.email, await hashPassword(p.data.password), p.data.orgName, p.data.region);
    return { userId: u.id, orgId: u.orgId };
  }

  async login(body: unknown, now = Date.now()) {
    const p = LoginSchema.safeParse(body);
    if (!p.success) throw new BadRequestException('Dados inválidos');
    const key = p.data.email.toLowerCase();
    const f = this.fails.get(key);
    if (f && f.n >= MAX_FAILS && now < f.until) throw new HttpException('Muitas tentativas. Tente mais tarde.', 429);
    const u = await this.users.byEmail(key);
    if (!u || !(await verifyPassword(p.data.password, u.passwordHash))) {
      const n = (f && now < f.until ? f.n : 0) + 1;
      this.fails.set(key, { n, until: now + LOCK_MS });
      throw new UnauthorizedException('Credenciais inválidas');
    }
    this.fails.delete(key);
    const token = await new SignJWT({ org: u.orgId, role: u.role }).setProtectedHeader({ alg: 'HS256' })
      .setSubject(u.id).setIssuedAt().setExpirationTime('1h').sign(this.secret);
    return { token };
  }

  async verify(token: string): Promise<Actor> {
    const { payload } = await jwtVerify(token, this.secret, { algorithms: ['HS256'] });
    return { userId: String(payload.sub), orgId: String(payload.org), role: payload.role as Role };
  }
}

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(@Inject(AuthService) private auth: AuthService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const h: string | undefined = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) throw new UnauthorizedException();
    try { req.actor = await this.auth.verify(h.slice(7)); return true; } catch { throw new UnauthorizedException(); }
  }
}

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private auth: AuthService) {}
  @Post('register') register(@Body() b: unknown) { return this.auth.register(b); }
  @Post('login') login(@Body() b: unknown) { return this.auth.login(b); }
}
export { UseGuards };
