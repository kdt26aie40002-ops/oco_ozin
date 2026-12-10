// API とエラー処理のテスト。本物の Ollama の代わりに、応答を切り替えられる偽の Ollama を立てる
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = 'qwen3.5:9b';
let mode = 'ok'; // ok / slow / broken / missing-model
let fake;
let fakeUrl;

function fakeReply(format) {
  const props = format?.properties ?? {};
  if (props.message) return { message: 'おはよう！例の会議資料、なるはやで頼むよ！' };
  if (props.comment) return { comment: '今日もよく頑張ったな！', emotion: 'happy' };
  const booleans = (p) => Object.fromEntries(Object.keys(p?.properties ?? {}).map((k) => [k, false]));
  return {
    checks: booleans(props.checks),
    ng: booleans(props.ng),
    character_message: 'もう一歩だぞ！',
    emotion: 'angry',
    explanation: '丁寧な言葉で引き受け、期限を確認しましょう。',
  };
}

async function startApp(env) {
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, HOST: '127.0.0.1', OLLAMA_MODEL: MODEL, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('サーバーが起動しません')), 10000);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('localhost')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on('exit', (code) => reject(new Error(`サーバーが終了しました (${code})`)));
  });
  return child;
}

let app;
let downApp;
const base = 'http://127.0.0.1:3917';
const downBase = 'http://127.0.0.1:3918';

const api = async (url, method = 'GET', body) => {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};

before(async () => {
  fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: MODEL }] }));
      if (req.url === '/api/generate') return res.end('{}');
      if (mode === 'missing-model') {
        res.statusCode = 404;
        return res.end(JSON.stringify({ error: `model "${MODEL}" not found, try pulling it first` }));
      }
      const body = JSON.parse(raw);
      const content = mode === 'broken' ? 'これはJSONではありません' : JSON.stringify(fakeReply(body.format));
      const send = () => res.end(JSON.stringify({ message: { role: 'assistant', content } }));
      if (mode === 'slow') setTimeout(send, 600);
      else send();
    });
  });
  await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
  fakeUrl = `http://127.0.0.1:${fake.address().port}`;
  app = await startApp({ PORT: '3917', OLLAMA_BASE_URL: fakeUrl });
  downApp = await startApp({ PORT: '3918', OLLAMA_BASE_URL: 'http://127.0.0.1:1' });
});

after(() => {
  app?.kill();
  downApp?.kill();
  fake?.close();
});

test('正常系：セッション開始 → 返信 → 指示書どおりの JSON が返る', async () => {
  mode = 'ok';
  const start = await api(`${base}/api/sessions`, 'POST', { characterId: 'onigawara', completedScenarioIds: [] });
  assert.equal(start.status, 201);
  assert.equal(start.data.timeline[0].type, 'scenario');
  assert.equal(start.data.timeline[1].type, 'character');

  const sent = await api(`${base}/api/sessions/${start.data.sessionId}/messages`, 'POST', { text: 'わかった' });
  assert.equal(sent.status, 200);
  const { reply } = sent.data;
  for (const key of ['character_message', 'emotion', 'evaluation', 'explanation', 'next_message']) {
    assert.ok(key in reply, `${key} がありません`);
  }
  assert.equal(reply.evaluation.grade, 'needs_work');
  assert.equal(sent.data.progress.done, 1);
  assert.ok(sent.data.entries.some((e) => e.type === 'evaluation'));
});

test('3往復で学習が終わり、結果を取得できる', async () => {
  mode = 'ok';
  const start = await api(`${base}/api/sessions`, 'POST', { characterId: 'hotokeda' });
  const id = start.data.sessionId;
  const early = await api(`${base}/api/sessions/${id}/result`);
  assert.equal(early.status, 409);
  for (let i = 0; i < 3; i++) {
    const r = await api(`${base}/api/sessions/${id}/messages`, 'POST', { text: '承知しました。' });
    assert.equal(r.status, 200);
  }
  const again = await api(`${base}/api/sessions/${id}/messages`, 'POST', { text: '承知しました。' });
  assert.equal(again.status, 409);
  const result = await api(`${base}/api/sessions/${id}/result`);
  assert.equal(result.status, 200);
  assert.equal(result.data.items.length, 3);
  assert.ok(result.data.comment.text);
});

test('返信を AI が処理している間は、その文章を pending として返す（ほかの画面から戻って開き直したとき用）', async () => {
  mode = 'ok';
  const start = await api(`${base}/api/sessions`, 'POST', { characterId: 'onigawara' });
  const id = start.data.sessionId;
  assert.equal(start.data.pending, null);
  mode = 'slow';
  const sending = api(`${base}/api/sessions/${id}/messages`, 'POST', { text: '承知しました。' });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const during = await api(`${base}/api/sessions/${id}`);
  assert.equal(during.data.pending, '承知しました。');
  assert.equal(during.data.progress.done, 0);
  assert.equal((await sending).status, 200);
  const done = await api(`${base}/api/sessions/${id}`);
  assert.equal(done.data.pending, null);
  assert.equal(done.data.progress.done, 1);
});

test('ホーム画面用：教材の一覧・上司のひと言・1回の件数', async () => {
  const list = await api(`${base}/api/scenarios`);
  assert.equal(list.status, 200);
  assert.ok(list.data.scenarios.length >= 3);
  for (const s of list.data.scenarios) assert.deepEqual(Object.keys(s).sort(), ['category', 'id', 'title']);
  const { characters } = (await api(`${base}/api/characters`)).data;
  for (const c of characters) {
    for (const key of ['new', 'waiting', 'reading', 'finished']) assert.ok(c.home?.[key], `${c.id}.home.${key}`);
    assert.equal(c.persona, undefined, '人格設定は画面に送らない');
  }
  const health = await api(`${base}/api/health`);
  assert.equal(health.data.scenariosPerSession, 3);
});

test('AI の応答が JSON でないときは、分かりやすいエラーを返し、進行は止める', async () => {
  mode = 'ok';
  const start = await api(`${base}/api/sessions`, 'POST', { characterId: 'yokomoji' });
  mode = 'broken';
  const sent = await api(`${base}/api/sessions/${start.data.sessionId}/messages`, 'POST', { text: '承知しました' });
  assert.equal(sent.status, 502);
  assert.equal(sent.data.error.code, 'AI_BAD_RESPONSE');
  assert.match(sent.data.error.message, /もう一度送信/);
  const view = await api(`${base}/api/sessions/${start.data.sessionId}`);
  assert.equal(view.data.progress.done, 0);
});

test('業務連絡の言い換えに失敗しても、教材の文でセッションを始められる', async () => {
  mode = 'broken';
  const start = await api(`${base}/api/sessions`, 'POST', { characterId: 'onigawara' });
  assert.equal(start.status, 201);
  assert.match(start.data.timeline[1].text, /なるはや/);
});

test('モデルが見つからないときは、pull の方法を案内する', async () => {
  mode = 'missing-model';
  const start = await api(`${base}/api/sessions`, 'POST', { characterId: 'onigawara' });
  assert.equal(start.status, 503);
  assert.equal(start.data.error.code, 'MODEL_NOT_FOUND');
  assert.match(start.data.error.message, /ollama pull/);
});

test('Ollama が起動していないときは、起動を案内する', async () => {
  const health = await api(`${downBase}/api/health`);
  assert.equal(health.data.ollama, false);
  const start = await api(`${downBase}/api/sessions`, 'POST', { characterId: 'onigawara' });
  assert.equal(start.status, 503);
  assert.equal(start.data.error.code, 'OLLAMA_UNAVAILABLE');
  assert.match(start.data.error.message, /Ollama/);
});

test('入力のチェック', async () => {
  mode = 'ok';
  const start = await api(`${base}/api/sessions`, 'POST', { characterId: 'onigawara' });
  const url = `${base}/api/sessions/${start.data.sessionId}/messages`;
  assert.equal((await api(url, 'POST', { text: '   ' })).status, 400);
  assert.equal((await api(url, 'POST', { text: 'あ'.repeat(201) })).status, 400);
  assert.equal((await api(`${base}/api/sessions/nope/messages`, 'POST', { text: 'はい' })).status, 404);
  assert.equal((await api(`${base}/api/sessions`, 'POST', { characterId: 'nobody' })).status, 404);
  assert.equal((await api(`${base}/api/unknown`)).status, 404);
});
