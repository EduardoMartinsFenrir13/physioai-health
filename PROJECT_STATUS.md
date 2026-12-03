# Status do projeto (v0.1.0-poc)

## Verificado (ambiente Linux do assistente, 29/11/2026)
- 12 testes matemáticos passam (ângulos 0/45/90/180°, invariância a escala e rotação, degenerado, EMA, contador).
- `next build` compila e gera as páginas estáticas.

## NÃO verificado
- Câmera, inferência do MediaPipe, desenho do esqueleto, GPU/CPU, FPS e contagem com vídeo real.
- Download do modelo (o ambiente do assistente não alcança storage.googleapis.com).
- Execução no Windows.

## Implementado (código escrito, ainda não testado com câmera)
Motion Studio: câmera local, esqueleto, ângulo do cotovelo (direito/esquerdo), ciclos, confiança, pausa automática por baixa confiança, gráfico, CSV/JSON, encerramento da câmera.

## Limitações
- Limiares de confiança (0,5) e de repetição (70°/150°) são de demonstração, não clínicos.
- Inferência na thread principal (Worker planejado).
- Sem i18n, banco de dados, login, ícones PWA, service worker nem app nativo.
- Aprovação da cofundadora clínica (movimento e finalidade) pendente.

## Dependências (versões fixas; licenças ainda NÃO verificadas)
next 15.5.29, react 19.3.1, @mediapipe/tasks-vision 1.2.3, typescript 6.0.3, vitest 5.1.0, vite 7.3.8. Modelo: pose_landmarker_lite float16 v1 (licença a confirmar).

## Próximas tarefas
1. Rodar no Windows e testar com câmera. 2. Mover inferência para Worker. 3. Verificar licenças. 4. Testar em 3 dispositivos. 5. Revisão clínica dos limiares.

## Banco de dados do MVP (rascunho, 29/11/2026)
- `packages/database/prisma/schema.prisma`: modelo do MVP (sem frames/landmarks/vídeo). NÃO validado: o ambiente do assistente não alcança binaries.prisma.sh. Rode `npx prisma validate` com DATABASE_URL de exemplo.
- `packages/database/rls.sql`: rascunho NÃO testado de isolamento por organização (RLS).
- Arquitetura: uma pilha por região (BR em São Paulo, US em Virgínia/Ohio), sem replicação. Depende de revisão jurídica (LGPD, HIPAA) antes de dados reais.

## API NestJS (apps/api) — 29/11/2026
Verificado no ambiente do assistente: 14 testes passam (cadastro, login, bloqueio após 5 falhas, token adulterado, papéis, isolamento por organização, validação, auditoria) e `tsc` compila. Teste manual com a API rodando: register e login funcionam; /sessions sem token dá 401; com token e corpo inválido dá 400 com os campos errados.
NÃO feito: persistência (os repositórios são EM MEMÓRIA e somem ao reiniciar; falta o adaptador Prisma/PostgreSQL), MFA, verificação de e-mail, recuperação de senha, cadastro de pacientes, rate limit entre instâncias, OpenAPI/Swagger, ligação do Motion Studio à API. Teste de sessão com sucesso só foi coberto por teste automatizado (não via HTTP).
Para rodar: copie `.env.example` para `apps/api/.env` e exporte JWT_SECRET; `npm run dev:api` (porta 3001).

## Pacientes e adaptador PostgreSQL (29/11/2026)
Verificado no ambiente do assistente: 21 testes passam e `tsc` compila. Fluxo HTTP real em memória: register, login, POST /patients (201), código repetido (409), POST /sessions válido (201, status PENDING).
NÃO verificado: TODO o caminho PostgreSQL. `apps/api/src/prisma-repos.ts` é código escrito sem rodar (o ambiente do assistente não gera o cliente Prisma), e o cliente está tipado como `any`. `packages/database` declara prisma e @prisma/client 6.19.3, mas o lockfile ainda não os inclui: `npm install` vai atualizá-lo.
Passos no seu computador: `docker compose up -d`; copiar `.env.example` para `apps/api/.env` com DATABASE_URL descomentada; `npm install`; `npm run db:validate`; `npm run db:migrate` (cria as tabelas); `npm run db:generate`; `npm run dev:api`. Se algum passo falhar, envie a mensagem de erro.
Limitações: RLS NÃO ativo (isolamento só no código); paciente só com código pseudônimo (sem nome/CPF e sem registro de consentimento); sem exercícios, revisão clínica nem listagens na API.

## Motion Studio ligado à API (29/11/2026)
Código: login, cadastro/escolha de paciente (só código pseudônimo) e envio das métricas ao encerrar a sessão (POST /sessions); GET /patients na API; CORS liberado para http://localhost:3000 fora de produção.
Verificado no ambiente do assistente: 22 testes da API passam; `tsc` e `next build` compilam; por HTTP, o preflight CORS da origem do app é aceito e o de uma origem estranha não recebe cabeçalho de permissão; GET /patients lista só os pacientes da organização do token e dá 401 sem token.
NÃO verificado: o fluxo completo no navegador (login e envio da sessão após uma captura real), pois depende de câmera e modelo. A contagem de perdas de rastreamento (trackingLossCount) é nova e não foi testada com vídeo.
Limitações: o token JWT fica só em memória (recarregar a página desloga); sem logout no servidor; sem DATABASE_URL a API usa memória e os dados somem; o cadastro de conta agora tem tela no Motion Studio (não testada no navegador).
Como rodar: terminal 1 `npm run dev:api` (com JWT_SECRET); terminal 2 `npm run dev`.

## Tela de criação de conta (29/11/2026)
Motion Studio: botão "Quero criar conta" (e-mail, senha de 12+ caracteres, nome da clínica, região BR/US) que chama POST /auth/register e entra em seguida. Verificado: `next build` compila e o endpoint já tinha teste automatizado e chamada HTTP. NÃO verificado no navegador. A região hoje é só um rótulo da organização: a separação real de servidores por região ainda não existe. Ainda faltam termos de uso/política de privacidade, verificação de e-mail e MFA antes de qualquer uso real.

## Deploy: Dockerfiles e guia (29/11/2026)
Criados: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.dockerignore`, `docker-compose.full.yml` e `docs/DEPLOYMENT_GUIDE.md`. Verificado: o site compila com `output: standalone` e gera o servidor mínimo. NÃO verificado: os Dockerfiles e o compose (sem Docker no ambiente do assistente), qualquer provedor, as migrações (a pasta migrations só existe depois de `npm run db:migrate` no seu computador), e `npm ci` (o lockfile precisa ser atualizado antes). Nada foi publicado.
