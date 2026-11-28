<a href="https://www.llmcodearena.com">
  <img alt="CodeArena" src="./public/og-image.png">
  <h1 align="center">CodeArena</h1>
</a>

<p align="center">
  Watch LLMs battle to build the same app and see a live leaderboard of the best OSS coding LLMs.
</p>

## Tech stack

- LLMs on [Together AI](https://dub.sh/together-ai) on Together AI to generate code
- [Sandpack](https://sandpack.codesandbox.io/) for rendering the UI code
- [Next.js](https://nextjs.org/) with TypeScript for the app framework
- [Shadcn](https://ui.shadcn.com/) for UI components & [Tailwind](https://tailwindcss.com/) for styling
- [Supabase](https://supabase.com/) Postgres (via Drizzle ORM + `postgres-js`) for battles/leaderboard storage
- [Plausible](https://plausible.io/) & [Helicone](https://helicone.ai/) for analytics & observability
- Deployed on [Vercel](https://vercel.com/)

## Cloning & running

1. Clone the repo: `git clone https://github.com/khanhlx6/codearena`
2. Copy `.example.env` to `.env.local` and fill in:
   - `TOGETHER_API_KEY=` — from [Together AI](https://api.together.xyz/settings/api-keys) (required for code generation)
   - `DATABASE_URL=` — Supabase pooled connection string (port 6543):
     `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres`
   - `HELICONE_API_KEY=` (optional)
3. Create the tables in Supabase (SQL editor or `npm run db:push` with Drizzle):
   `battles` + `apps` — see `src/schema.ts`.
4. Run `npm install` and `npm run dev` to install dependencies and run locally.

## Deploying to Vercel + Supabase

1. Create a Supabase project (region `ap-southeast-1` recommended for VN) and run the schema above.
2. Import this repo in Vercel (framework: Next.js) or use the Vercel connector.
3. Set env vars in Vercel (Production + Preview):
   - `DATABASE_URL` = Supabase pooled URL
   - `TOGETHER_API_KEY` = Together AI key
   - `HELICONE_API_KEY` (optional)
4. Deploy. The `/top-models` leaderboard reads from Supabase at request time (`force-dynamic`), so no rebuild is needed when data changes.

## Future tasks

- [ ] Add two chained LLM calls generations for better results (also do a DB migration to tag each app/battle with single/multi calls)
- [ ] Add Elo scores
- [ ] Add the abilty to generate + run scripts
