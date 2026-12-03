import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
// output standalone gera um servidor mínimo para Docker; outputFileTracingRoot inclui os pacotes do monorepo.
export default { transpilePackages: ['@physioai/biomechanics'], reactStrictMode: true, output: 'standalone', outputFileTracingRoot: root };
