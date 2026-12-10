import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT_DIR } from './config.js';

// 学習セッションはメモリに置き、内容は logs/sessions/ に JSON で残す（AI の精度確認用）

const sessions = new Map();
const MAX_SESSIONS = 200;
const LOG_DIR = path.join(ROOT_DIR, 'logs', 'sessions');

export function createSession(data) {
  const session = { id: randomUUID(), createdAt: new Date().toISOString(), ...data };
  sessions.set(session.id, session);
  if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  return session;
}

export function getSession(id) {
  return sessions.get(id);
}

export async function saveSessionLog(session) {
  const { busy, pendingText, resultPromise, nextOpening, ...data } = session;
  try {
    await mkdir(LOG_DIR, { recursive: true });
    await writeFile(path.join(LOG_DIR, `${session.id}.json`), JSON.stringify(data, null, 2));
  } catch (err) {
    console.warn('[log] セッションの保存に失敗しました:', err.message);
  }
}
