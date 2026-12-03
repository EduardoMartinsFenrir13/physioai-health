// Copia o WASM do MediaPipe (do npm) e baixa o modelo Lite para apps/web/public. Funciona no Windows.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const wasmSrc = 'node_modules/@mediapipe/tasks-vision/wasm';
if (!existsSync(wasmSrc)) { console.error('Rode "npm install" primeiro.'); process.exit(1); }
mkdirSync('apps/web/public/mediapipe', { recursive: true });
cpSync(wasmSrc, 'apps/web/public/mediapipe/wasm', { recursive: true });
console.log('WASM copiado.');

const url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
mkdirSync('apps/web/public/models', { recursive: true });
const res = await fetch(url);
if (!res.ok) { console.error('Falha ao baixar o modelo:', res.status); process.exit(1); }
const buf = Buffer.from(await res.arrayBuffer());
writeFileSync('apps/web/public/models/pose_landmarker_lite.task', buf);
console.log('Modelo salvo. SHA-256:', createHash('sha256').update(buf).digest('hex'));
console.log('Confira a licença do modelo antes de qualquer uso comercial.');
