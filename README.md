<a href="https://www.llmcodearena.com">
  <img alt="CodeArena" src="./public/og-image.png">
  <h1 align="center">CodeArena</h1>
</a>

<p align="center">
  Watch LLMs battle to build the same app and see a live leaderboard of the best OSS coding LLMs.
</p>

## Tech stack

- **AI miễn phí**: [Groq](https://console.groq.com) · [Google Gemini](https://aistudio.google.com/apikey) · [Mistral](https://console.mistral.ai/api-keys) · [OpenRouter](https://openrouter.ai/keys) · [Cloudflare Workers AI](https://dash.cloudflare.com/profile/api-tokens) — tất cả qua endpoint OpenAI-compatible, **không cần thẻ tín dụng**
- [Sandpack](https://sandpack.codesandbox.io/) for rendering the UI code
- [Next.js](https://nextjs.org/) with TypeScript for the app framework
- [Shadcn](https://ui.shadcn.com/) for UI components & [Tailwind](https://tailwindcss.com/) for styling
- [Supabase](https://supabase.com/) Postgres (via Drizzle ORM + `postgres-js`) for battles/leaderboard storage
- [Plausible](https://plausible.io/) for analytics
- Deployed on [Vercel](https://vercel.com/)

## API key miễn phí + tự xoay vòng (key pool)

Không dùng `TOGETHER_API_KEY` nữa. Mỗi provider free tier có hạn mức **theo ngày**, nên
project hỗ trợ khai nhiều key và **tự rotate** khi một key hết lượt (401/402/403/429):

```
GROQ_API_KEY, GROQ_API_KEY1, ...
GEMINI_API_KEY, GEMINI_API_KEY1, ...
MISTRAL_API_KEY, MISTRAL_API_KEY1, ...
OPENROUTER_API_KEY, OPENROUTER_API_KEY1, ...
CLOUDFLARE_API_KEY (+ CLOUDFLARE_ACCOUNT_ID bắt buộc)
```

| Provider | Free tier | Lấy key |
| --- | --- | --- |
| Groq | ~1.000 req/ngày/model | https://console.groq.com/keys |
| Google Gemini | free tier, 1M context | https://aistudio.google.com/apikey |
| Mistral AI | plan "Experiment", ~1B token/tháng | https://console.mistral.ai/api-keys |
| OpenRouter | model `:free`, 50 req/ngày | https://openrouter.ai/keys |

### Kiểm tra key đang chạy
```
GET /api/ai-health              # kiểm tra tất cả provider đã cấu hình
GET /api/ai-health?provider=groq
```
Trả về JSON: provider nào có key, số key trong pool, model đang dùng, HTTP status
và message lỗi (không bao giờ trả giá trị key). Dùng khi nghi một key hết hạn mức.
| Cloudflare Workers AI | 10.000 neurons/ngày | https://dash.cloudflare.com/profile/api-tokens |

Đã cân nhắc và **loại** (11/2026): GitHub Models (khai tử 30/7/2026), Cerebras
(không còn free tier thường trực, cần thẻ), Hugging Face (free chỉ $0.10 credit/tháng).

Cơ chế: `src/lib/ai/api-key-pool.ts` (dò key tăng dần, nhớ key đang chạy tốt) +
`src/lib/ai/providers.ts` (khai báo provider, model, baseUrl) +
`src/app/api/generate-app/route.ts` (gọi `POST {baseUrl}/chat/completions`, stream SSE).

- Model của provider chưa có key sẽ **tự ẩn khỏi UI** (tránh bấm rồi lỗi).
- Provider đổi/xoá model? Không cần sửa code — set env override:
  `GROQ_MODEL_GPT_OSS_120B=...`, `MISTRAL_MODEL_CODESTRAL=...`,
  `OPENROUTER_MODEL_NEMOTRON_3_ULTRA=...`, `CLOUDFLARE_MODEL_CF_GPT_OSS_120B=...`
- Danh sách model hiển thị trên UI nằm trong `MODELS` (`src/lib/ai/providers.ts`).

## Cloning & running

1. Clone the repo: `git clone https://github.com/khanhlx6/codearena`
2. Copy `.example.env` → `.env.local` và điền `GROQ_API_KEY` (và/hoặc `GEMINI_API_KEY`),
   `DATABASE_URL` (Supabase pooled URL).
3. Tạo bảng trong Supabase (`battles`, `apps` — xem `src/schema.ts`), có thể dùng
   `npm run db:push` với Drizzle.
4. `npm install` rồi `npm run dev`.

## Deploying to Vercel + Supabase

1. Tạo Supabase project và chạy schema (`battles` + `apps`).
2. Import repo vào Vercel (framework: Next.js).
3. Set env vars (Production + Preview) — ít nhất 1 provider AI:
   - `GROQ_API_KEY` (+ `GROQ_API_KEY1`, ... nếu muốn dự phòng)
   - `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY` (`:free`)
   - `CLOUDFLARE_API_KEY` + `CLOUDFLARE_ACCOUNT_ID`
   - `DATABASE_URL` = Supabase pooled URL
4. Deploy. `/top-models` đọc Supabase lúc request (`force-dynamic`) nên không cần rebuild
   khi có dữ liệu mới.

## Future tasks

- [ ] Elo scores
- [ ] Fallback chéo provider khi tất cả key của 1 provider hết hạn mức
- [ ] Cache kết quả battle để tiết kiệm quota free tier
