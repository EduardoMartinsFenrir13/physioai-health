# PhysioAI Motion Studio (prova de conceito experimental)

Tecnologia experimental, sem finalidade diagnóstica ou prescritiva. O ângulo é uma estimativa aparente em 2D, não goniometria clínica. O vídeo é processado no navegador e não é enviado a servidores.

## Rodar no Windows (PowerShell)
Requisito: Node.js 20 ou superior e Git.
```
cd physioai
npm install
npm run setup:model   # copia o WASM e baixa o modelo Lite (precisa de internet)
npm test              # testes matemáticos
npm run dev           # abre em http://localhost:3000
```
A câmera funciona em `localhost`. Em outro dispositivo é preciso HTTPS (não configurado).

## Estrutura
- `packages/biomechanics`: ângulo 2D, suavização (EMA) e contador de repetições com histerese, com testes (Vitest).
- `apps/web`: Next.js + MediaPipe Pose Landmarker (Motion Studio).
- `scripts/setup-model.mjs`: prepara os arquivos do modelo (fora do Git).

## Fórmula
θ = arccos((u·v)/(|u||v|)), u = ombro−cotovelo, v = punho−cotovelo, em pixels (x·largura, y·altura), com o cosseno limitado a [−1, 1]. Retorna nulo se um segmento tiver comprimento ~0.
