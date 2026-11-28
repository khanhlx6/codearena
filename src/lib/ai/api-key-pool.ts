// src/lib/ai/api-key-pool.ts
//
// "API key pool + auto-rotation" — cùng quy ước với repo ai-doctor-admin
// (api/_lib/apiKeyPool.js), viết lại bằng TypeScript cho Next.js.
//
// VÌ SAO: free tier (Groq/Gemini) có hạn mức theo NGÀY. Khi 1 key hết lượt,
// toàn bộ request sẽ lỗi 429 cho tới hôm sau. Khai nhiều key và tự xoay vòng
// giúp site vẫn chạy — chỉ cần thêm biến môi trường, KHÔNG sửa code:
//
//   GROQ_API_KEY, GROQ_API_KEY1, GROQ_API_KEY2, ...
//   GEMINI_API_KEY, GEMINI_API_KEY1, GEMINI_API_KEY2, ...
//
// Dò tăng dần 1, 2, 3... tới khi gặp MAX_CONSECUTIVE_MISSING số liên tiếp
// không có giá trị thì dừng (tránh quét vô hạn).

const MAX_CONSECUTIVE_MISSING = 5;
const HARD_SAFETY_CEILING = 2000;

export type PooledKey = { label: string; key: string };

/** Đọc toàn bộ key của 1 prefix env theo thứ tự <PREFIX>, <PREFIX>1, <PREFIX>2, ... */
export function loadApiKeyPool(
  prefix: string,
  env: NodeJS.ProcessEnv = process.env,
): PooledKey[] {
  const pool: PooledKey[] = [];

  const base = env[prefix];
  if (typeof base === "string" && base.trim()) {
    pool.push({ label: prefix, key: base.trim() });
  }

  let consecutiveMissing = 0;
  for (let i = 1; i <= HARD_SAFETY_CEILING; i++) {
    const label = `${prefix}${i}`;
    const value = env[label];
    if (typeof value === "string" && value.trim()) {
      pool.push({ label, key: value.trim() });
      consecutiveMissing = 0;
    } else {
      consecutiveMissing++;
      if (consecutiveMissing >= MAX_CONSECUTIVE_MISSING) break;
    }
  }

  return pool;
}

/** Nhớ key vừa chạy tốt theo prefix, để instance "warm" dùng lại key đó. */
const stickyKeyIndexByPrefix = new Map<string, number>();

export function getStickyKeyIndex(prefix: string): number {
  return stickyKeyIndexByPrefix.get(prefix) ?? 0;
}

export function setStickyKeyIndex(prefix: string, index: number): void {
  stickyKeyIndexByPrefix.set(prefix, index);
}

/**
 * Status/message nào thì coi là "key này hết hạn mức / hỏng" → thử key kế.
 * 401/402/403/429 là các mã phổ biến của hết quota, hết billing, key bị thu hồi.
 */
export function isRotatableFailure(
  status: number,
  message?: string | null,
): boolean {
  if ([401, 402, 403, 408, 429, 500, 502, 503, 504].includes(status)) return true;
  const text = (message || "").toLowerCase();
  return (
    text.includes("rate limit") ||
    text.includes("rate_limit") ||
    text.includes("quota") ||
    text.includes("resource_exhausted") ||
    text.includes("insufficient") ||
    text.includes("billing") ||
    text.includes("exceeded") ||
    text.includes("overloaded")
  );
}
