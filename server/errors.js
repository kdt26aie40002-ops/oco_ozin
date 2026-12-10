// 画面にそのまま表示できるメッセージを持つエラー
export class AppError extends Error {
  constructor(code, message, status = 500, detail) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}
