// バックエンド（ローカル API サーバー）との通信。Ollama には直接アクセスしない

export class ApiError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request(method, path, body, { timeoutMs = 120000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new ApiError('CLIENT_TIMEOUT', '応答がありませんでした。もう一度お試しください。');
    }
    throw new ApiError('NETWORK', 'アプリのサーバーに接続できません。サーバー（npm start）が起動しているか確認してください。');
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // JSON でない応答はエラーとして扱う
  }
  if (!res.ok || !data) {
    throw new ApiError(
      data?.error?.code ?? `HTTP_${res.status}`,
      data?.error?.message ?? `エラーが発生しました（${res.status}）。もう一度お試しください。`,
      res.status,
    );
  }
  return data;
}

export const api = {
  health: () => request('GET', '/api/health', null, { timeoutMs: 8000 }),
  warmUp: () => request('POST', '/api/warmup', {}).catch(() => null),
  characters: () => request('GET', '/api/characters'),
  scenarios: () => request('GET', '/api/scenarios'),
  createSession: (characterId, completedScenarioIds) =>
    request('POST', '/api/sessions', { characterId, completedScenarioIds }),
  getSession: (sessionId) => request('GET', `/api/sessions/${encodeURIComponent(sessionId)}`),
  sendMessage: (sessionId, text) => request('POST', `/api/sessions/${encodeURIComponent(sessionId)}/messages`, { text }),
  getResult: (sessionId) => request('GET', `/api/sessions/${encodeURIComponent(sessionId)}/result`),
};
