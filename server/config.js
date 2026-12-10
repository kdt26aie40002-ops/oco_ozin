import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const file = JSON.parse(readFileSync(path.join(ROOT_DIR, 'config.json'), 'utf8'));

// config.json の値を、必要に応じて環境変数で上書きできるようにする
export const config = {
  ...file,
  server: {
    ...file.server,
    host: process.env.HOST ?? file.server.host,
    port: Number(process.env.PORT ?? file.server.port),
  },
  ollama: {
    ...file.ollama,
    baseUrl: (process.env.OLLAMA_BASE_URL ?? file.ollama.baseUrl).replace(/\/+$/, ''),
    model: process.env.OLLAMA_MODEL ?? file.ollama.model,
  },
};
