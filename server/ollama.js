import { config } from './config.js';
import { AppError } from './errors.js';

// Ollama との通信はすべてこのファイルで行う（ブラウザから直接は呼ばない）

let thinkSupported = true;

export async function ollamaChat({ messages, format, options = {} }) {
  const { model, think, keepAlive, timeoutMs } = config.ollama;
  const body = {
    model,
    messages,
    format,
    stream: false,
    keep_alive: keepAlive,
    options: { ...config.ollama.options, ...options },
  };
  // Qwen3 系は「考える」過程を出力するので、デモでは応答速度を優先してオフにする
  if (typeof think === 'boolean' && thinkSupported) body.think = think;

  const res = await post('/api/chat', body, timeoutMs);
  if (!res.ok) {
    const message = await readError(res);
    // think に対応していないモデルに切り替えた場合は、think なしでやり直す
    if (res.status === 400 && 'think' in body && /think/i.test(message)) {
      thinkSupported = false;
      return ollamaChat({ messages, format, options });
    }
    throw toHttpError(res.status, message, model);
  }
  const data = await res.json();
  return data.message?.content ?? '';
}

async function post(endpoint, body, timeoutMs) {
  try {
    return await fetch(config.ollama.baseUrl + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new AppError('OLLAMA_TIMEOUT', 'AIの応答に時間がかかりすぎています。少し待ってから、もう一度送信してください。', 504);
    }
    throw new AppError(
      'OLLAMA_UNAVAILABLE',
      'AI（Ollama）に接続できません。Ollamaアプリが起動しているか確認してください。',
      503,
      err.cause?.code ?? err.message,
    );
  }
}

async function readError(res) {
  const text = await res.text().catch(() => '');
  try {
    return JSON.parse(text).error ?? text;
  } catch {
    return text;
  }
}

function toHttpError(status, message, model) {
  if (status === 404 || /not found/i.test(message)) {
    return new AppError(
      'MODEL_NOT_FOUND',
      `AIモデル「${model}」が見つかりません。ターミナルで「ollama pull ${model}」を実行してください。`,
      503,
      message,
    );
  }
  return new AppError('OLLAMA_ERROR', 'AIでエラーが発生しました。もう一度送信してください。', 502, `${status} ${message}`);
}

// Ollama が起動しているか、設定したモデルがダウンロード済みかを調べる
export async function checkOllama() {
  const { model, baseUrl } = config.ollama;
  try {
    const res = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
    const data = await res.json();
    const names = (data.models ?? []).map((m) => m.name);
    const fullName = model.includes(':') ? model : `${model}:latest`;
    return { ollama: true, model, modelAvailable: names.includes(model) || names.includes(fullName) };
  } catch {
    return { ollama: false, model, modelAvailable: false };
  }
}

// モデルを先にメモリへ読み込んでおき、最初の返事を待つ時間を短くする
let warming = null;
export function warmUp() {
  const { baseUrl, model, keepAlive } = config.ollama;
  warming ??= fetch(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, keep_alive: keepAlive }),
    signal: AbortSignal.timeout(120000),
  })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      warming = null;
    });
  return warming;
}
