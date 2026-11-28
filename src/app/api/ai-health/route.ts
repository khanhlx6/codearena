import {
  AI_PROVIDERS,
  MODELS,
  chatCompletionsUrl,
  configuredProviders,
  modelOverrideEnvName,
  resolveModelApiName,
  type AiProvider,
} from "@/lib/ai/providers";
import { loadApiKeyPool } from "@/lib/ai/api-key-pool";

// Node runtime: cần đọc env server-only + gọi mạng tới các provider.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Chẩn đoán nhiều model nên cần thời gian hơn 1 request thường.
export const maxDuration = 60;

type ModelCheck = {
  provider: AiProvider;
  modelKey: string;
  /** env var có thể override model, vd OPENROUTER_MODEL_<KEY> */
  overrideEnv: string;
  /** tên model gửi lên API */
  apiName: string;
  keyEnv?: string;
  ok: boolean;
  status?: number;
  detail?: string;
  sample?: string;
  ms?: number;
};

/**
 * Gửi 1 request rất nhỏ để biết model/key có dùng được không.
 * Không bao giờ trả giá trị key ra ngoài.
 */
async function probe(
  provider: AiProvider,
  apiName: string,
  maxTokens = 16,
): Promise<{
  ok: boolean;
  status?: number;
  detail?: string;
  sample?: string;
  keyEnv?: string;
  ms: number;
}> {
  const config = AI_PROVIDERS[provider];
  const pool = loadApiKeyPool(config.envPrefix);
  if (pool.length === 0) {
    return { ok: false, detail: "chưa cấu hình key", ms: 0 };
  }

  const started = Date.now();
  let lastDetail = "";
  let lastStatus: number | undefined;
  let lastKeyEnv: string | undefined;

  for (const { key, label } of pool.slice(0, 3)) {
    lastKeyEnv = label;
    try {
      const res = await fetch(chatCompletionsUrl(provider), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          ...(config.extraHeaders ?? {}),
        },
        body: JSON.stringify({
          model: apiName,
          messages: [{ role: "user", content: "Reply with the single word: OK" }],
          max_tokens: maxTokens,
          stream: false,
          ...(config.usesMaxCompletionTokens
            ? { max_completion_tokens: maxTokens }
            : {}),
        }),
        cache: "no-store",
      });

      const ms = Date.now() - started;

      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          choices?: {
            message?: { content?: string; reasoning?: string };
          }[];
        } | null;
        const message = data?.choices?.[0]?.message;
        return {
          ok: true,
          status: res.status,
          keyEnv: label,
          ms,
          sample: (message?.content || message?.reasoning || "").slice(0, 60),
        };
      }

      lastStatus = res.status;
      const text = (await res.text().catch(() => "")).slice(0, 220);
      lastDetail = `HTTP ${res.status} — ${text}`;

      // 401/403/429: thử key tiếp theo trong pool
      if (![401, 403, 429].includes(res.status)) break;
    } catch (error) {
      lastDetail = error instanceof Error ? error.message : "network error";
    }
  }

  return {
    ok: false,
    status: lastStatus,
    detail: lastDetail,
    keyEnv: lastKeyEnv,
    ms: Date.now() - started,
  };
}

/** Chạy song song có giới hạn để không vượt rate-limit của provider. */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Chẩn đoán key/model AI thật. Không trả giá trị key.
 *
 *   GET /api/ai-health                        → kiểm tra mọi model đã khai báo
 *   GET /api/ai-health?provider=groq           → chỉ 1 provider
 *   GET /api/ai-health?provider=mistral&model=mistral-small-latest  → thử model bất kỳ
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const onlyProvider = params.get("provider") as AiProvider | null;
  const probeModel = params.get("model");

  const configured = configuredProviders();
  const active = configured.filter(
    (provider) => !onlyProvider || provider === onlyProvider,
  );

  // Chế độ thử 1 model bất kỳ (dùng khi cần tìm model free còn sống)
  if (probeModel) {
    if (!onlyProvider) {
      return Response.json(
        { error: "Thiếu ?provider= khi dùng ?model=" },
        { status: 400 },
      );
    }
    if (!configured.includes(onlyProvider)) {
      return Response.json(
        {
          error: `Provider ${onlyProvider} chưa có key. Cần ${
            AI_PROVIDERS[onlyProvider]?.requiredEnv
          }`,
        },
        { status: 503 },
      );
    }
    const result = await probe(onlyProvider, probeModel, 32);
    return Response.json(
      { provider: onlyProvider, apiName: probeModel, ...result },
      { headers: { "cache-control": "no-store" } },
    );
  }

  const targets = MODELS.filter((model) => active.includes(model.provider));

  const checks = await mapLimit(targets, 4, async (model): Promise<ModelCheck> => {
    const apiName = resolveModelApiName(model);
    const result = await probe(model.provider, apiName);
    return {
      provider: model.provider,
      modelKey: model.key,
      overrideEnv: modelOverrideEnvName(model),
      apiName,
      ...result,
    };
  });

  const ok = checks.filter((check) => check.ok).length;

  return Response.json(
    {
      checkedAt: new Date().toISOString(),
      summary: {
        models: checks.length,
        ok,
        failed: checks.length - ok,
        providers: active.length,
        configuredButUnused: configured.filter(
          (provider) => !active.includes(provider),
        ),
      },
      providers: active.map((provider) => {
        const config = AI_PROVIDERS[provider];
        const pool = loadApiKeyPool(config.envPrefix);
        return {
          provider,
          label: config.label,
          keyCount: pool.length,
          keys: pool.map((entry) => entry.label),
        };
      }),
      models: checks,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
