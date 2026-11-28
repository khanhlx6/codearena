import {
  AI_PROVIDERS,
  chatCompletionsUrl,
  configuredProviders,
  MODELS,
  resolveModelApiName,
  type AiProvider,
} from "@/lib/ai/providers";
import { loadApiKeyPool } from "@/lib/ai/api-key-pool";

// Node runtime: cần đọc env server-only + gọi mạng tới các provider.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CheckResult = {
  provider: AiProvider;
  label: string;
  keyCount: number;
  model?: string;
  ok: boolean;
  status?: number;
  /** thông báo ngắn, đã lược bớt để không lộ key */
  detail?: string;
  sample?: string;
  keyTried?: string;
};

/** Lấy model đại diện của provider (model đầu tiên trong MODELS). */
function representativeModel(provider: AiProvider) {
  return MODELS.find((model) => model.provider === provider);
}

/**
 * Chẩn đoán key AI thật: gửi 1 request rất nhỏ tới từng provider đã cấu hình
 * để biết key nào dùng được. Không trả giá trị key ra ngoài.
 *
 *   GET /api/ai-health
 *   GET /api/ai-health?provider=groq
 */
export async function GET(request: Request) {
  const only = new URL(request.url).searchParams.get("provider");
  const providers = configuredProviders().filter(
    (provider) => !only || provider === only,
  );

  const results: CheckResult[] = [];

  for (const provider of providers) {
    const config = AI_PROVIDERS[provider];
    const pool = loadApiKeyPool(config.envPrefix);
    const entry = representativeModel(provider);

    const base: CheckResult = {
      provider,
      label: config.label,
      keyCount: pool.length,
      model: entry ? resolveModelApiName(entry) : undefined,
      ok: false,
    };

    if (!entry) {
      results.push({ ...base, detail: "Không có model nào cho provider này" });
      continue;
    }

    let reported = false;
    let lastDetail = "";

    // Thử tối đa 3 key đầu tiên trong pool
    for (const { key, label } of pool.slice(0, 3)) {
      try {
        const res = await fetch(chatCompletionsUrl(provider), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${key}`,
            ...(config.extraHeaders ?? {}),
          },
          body: JSON.stringify({
            model: resolveModelApiName(entry),
            messages: [{ role: "user", content: "Say OK" }],
            max_tokens: 16,
            stream: false,
          }),
          cache: "no-store",
        });

        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            choices?: { message?: { content?: string } }[];
          } | null;
          results.push({
            ...base,
            ok: true,
            status: res.status,
            keyTried: label,
            sample: data?.choices?.[0]?.message?.content?.slice(0, 40),
          });
          reported = true;
          break;
        }

        const text = (await res.text().catch(() => "")).slice(0, 240);
        lastDetail = `${label}: HTTP ${res.status} — ${text}`;

        // Lỗi không mang tính "key hết hạn mức" thì báo luôn
        if (![401, 402, 403, 429].includes(res.status)) break;
      } catch (error) {
        lastDetail = `${label}: ${
          error instanceof Error ? error.message : "network error"
        }`;
      }
    }

    if (!reported) results.push({ ...base, detail: lastDetail });
  }

  return Response.json(
    {
      checkedAt: new Date().toISOString(),
      providerCount: results.length,
      results,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
