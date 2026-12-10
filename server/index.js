import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { config, ROOT_DIR } from './config.js';
import { AppError } from './errors.js';
import { characters, publicCharacter, scenarios } from './data.js';
import { checkOllama, warmUp } from './ollama.js';
import * as game from './game.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

// ---------- API ----------

app.get('/api/health', async (req, res) => {
  const status = await checkOllama();
  res.json({
    ...status,
    appName: config.appName,
    company: config.company,
    maxInputLength: config.learning.maxInputLength,
    scenariosPerSession: config.learning.scenariosPerSession,
  });
});

app.post('/api/warmup', (req, res) => {
  warmUp();
  res.json({ ok: true });
});

app.get('/api/characters', (req, res) => {
  res.json({ characters: characters.map(publicCharacter) });
});

// ホーム画面の「学習の記録」用（教材の名前と分類だけ）
app.get('/api/scenarios', (req, res) => {
  res.json({ scenarios: scenarios.map(({ id, title, category }) => ({ id, title, category })) });
});

app.post('/api/sessions', async (req, res) => {
  const { characterId, completedScenarioIds } = req.body ?? {};
  const completed = Array.isArray(completedScenarioIds)
    ? completedScenarioIds.filter((id) => typeof id === 'string')
    : [];
  res.status(201).json(await game.startSession({ characterId, completedScenarioIds: completed }));
});

app.get('/api/sessions/:id', (req, res) => {
  res.json(game.getSessionView(req.params.id));
});

app.post('/api/sessions/:id/messages', async (req, res) => {
  res.json(await game.reply(req.params.id, req.body?.text));
});

app.get('/api/sessions/:id/result', async (req, res) => {
  res.json(await game.getResult(req.params.id));
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'APIが見つかりません。' } });
});

// ---------- 画面（静的ファイル） ----------

app.use(express.static(path.join(ROOT_DIR, 'public')));

// ---------- エラー処理 ----------

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: '送信内容を読み取れませんでした。' } });
  }
  if (err instanceof AppError) {
    if (err.status >= 500) console.warn(`[${err.code}] ${err.message}${err.detail ? `（${err.detail}）` : ''}`);
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'サーバーでエラーが発生しました。' } });
});

// ---------- 起動 ----------

const { host, port } = config.server;
const server = http.createServer(app);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  ポート ${port} は使用中です。config.json の server.port か、環境変数 PORT で別の番号にしてください。\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

server.listen(port, host, async () => {
  console.log(`\n  ${config.appName}（デモ版）を起動しました`);
  console.log(`  → http://localhost:${port}`);
  if (host === '0.0.0.0') {
    for (const ip of lanAddresses()) console.log(`  → http://${ip}:${port}  （同じWi-Fiのスマートフォンから）`);
  }

  const status = await checkOllama();
  if (!status.ollama) {
    console.log(`\n  ⚠ Ollama に接続できません（${config.ollama.baseUrl}）。Ollama アプリを起動してください。`);
  } else if (!status.modelAvailable) {
    console.log(`\n  ⚠ AIモデル「${status.model}」が見つかりません。次のコマンドでダウンロードしてください:`);
    console.log(`     ollama pull ${status.model}`);
  } else {
    console.log(`  AIモデル: ${status.model}（準備OK）`);
    warmUp();
  }
  console.log('');
});

function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((net) => net && net.family === 'IPv4' && !net.internal)
    .map((net) => net.address);
}
