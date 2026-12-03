# Guia de deploy (rascunho, NADA foi publicado nem testado em provedor)

Regras do projeto: sem deploy público nem serviço pago sem autorização dos fundadores; dados reais só após revisão jurídica (LGPD/HIPAA), MFA, termos e política de privacidade.

## 0. Antes de qualquer provedor (no seu computador)
1. `docker compose up -d` e `npm install`.
2. `npm run db:validate`, depois `npm run db:migrate` (cria a pasta `packages/database/prisma/migrations`; **faça commit dela**) e `npm run db:generate`.
3. Faça commit do `package-lock.json` atualizado e troque `npm install` por `npm ci` nos Dockerfiles.
4. Teste o conjunto: `docker compose -f docker-compose.full.yml up --build` (defina `JWT_SECRET`). Os Dockerfiles NÃO foram testados pelo assistente (sem Docker no ambiente dele).

## 1. Variáveis de ambiente
- API: `DATABASE_URL`, `JWT_SECRET` (32+ caracteres, aleatório), `WEB_ORIGIN` (URL exata do site), `NODE_ENV=production`.
- Site: `NEXT_PUBLIC_API_URL` é definida **na hora do build** (argumento do Dockerfile).
- Nunca commitar segredos. Use o cofre do provedor.

## 2. Opção A — Railway (dados sintéticos / protótipo)
Passos gerais (confirme nomes e menus na documentação da Railway, escrevi de memória):
1. Projeto novo, adicionar o serviço PostgreSQL.
2. Dois serviços a partir do repositório GitHub (privado): `api` (Dockerfile `apps/api/Dockerfile`) e `web` (Dockerfile `apps/web/Dockerfile`), ambos com a raiz do repositório como contexto.
3. Variáveis da API: `DATABASE_URL` apontando para o banco do projeto, `JWT_SECRET`, `WEB_ORIGIN`.
4. Rodar as migrações uma vez por versão: `npx prisma migrate deploy --schema packages/database/prisma/schema.prisma`.
5. Anotar a URL pública da API, definir `NEXT_PUBLIC_API_URL` no site e refazer o build do site.
Limite: não confirmei região no Brasil; use só com dados sintéticos.

## 3. Opção B — AWS (piloto no Brasil, região de São Paulo)
Esboço a validar com um profissional de nuvem:
- RDS PostgreSQL em sa-east-1: criptografia ligada, backups automáticos com retenção definida, acesso só pela rede privada, depois Multi-AZ.
- Contêineres (API e site) em ECS Fargate ou outro serviço de contêiner disponível na região (confirmar), atrás de HTTPS.
- Segredos no Secrets Manager; chaves de criptografia no KMS; logs sem dados pessoais.
- Confirmar quais serviços existem em São Paulo e são elegíveis a HIPAA antes de usá-los nos EUA.
- Custos: calcular na calculadora da AWS (não estimei).

## 4. Backup e restauração (obrigatório em qualquer opção)
- Backup lógico (PowerShell ou bash): `pg_dump --format=custom --no-owner "$DATABASE_URL" -f physioai_AAAAMMDD.dump`
- Guardar a cópia criptografada em local **diferente** do provedor do banco.
- **Teste de restauração** (mensal): crie um banco vazio descartável e rode `pg_restore --clean --if-exists --no-owner -d "$URL_DO_BANCO_DE_TESTE" physioai_AAAAMMDD.dump`; confira contagem de linhas de Patient e MotionSession.
- Backup só vale depois de restaurado com sucesso.

## 5. Checklist antes de dados reais
Revisão jurídica (LGPD/HIPAA, contratos BAA), MFA, verificação de e-mail, termos e política de privacidade, RLS ativo e testado, logs sem dados pessoais, plano de resposta a incidentes, retenção e exclusão definidas.
