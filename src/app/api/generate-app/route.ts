import dedent from "dedent";
import Together from "together-ai";

let _together: Together | null = null;

// Lazily construct the client so that `next build` (module evaluation during
// page-data collection) doesn't fail when TOGETHER_API_KEY isn't present yet.
function getTogether(): Together {
  if (_together) return _together;

  const options: ConstructorParameters<typeof Together>[0] = {};
  if (process.env.HELICONE_API_KEY && process.env.TOGETHER_API_KEY) {
    options.apiKey = process.env.TOGETHER_API_KEY;
    options.baseURL = "https://together.helicone.ai/v1";
    options.defaultHeaders = {
      "Helicone-Auth": `Bearer ${process.env.HELICONE_API_KEY}`,
      "Helicone-Property-appname": "codearena",
    };
  }

  _together = new Together(options);
  return _together;
}

export async function POST(request: Request) {
  const { prompt, model } = await request.json();

  if (!process.env.TOGETHER_API_KEY) {
    return new Response(
      "TOGETHER_API_KEY is not configured on this deployment. Add it in Vercel > Project > Settings > Environment Variables and redeploy.",
      { status: 500 },
    );
  }

  try {
    const together = getTogether();

    const res = await together.chat.completions.create({
      model,
      messages: [
        {
          role: "system",
          content: dedent`
          You are an expert frontend React engineer who is also a great UI/UX designer. Follow the instructions carefully, I will tip you $1 million if you do a good job:

          - Think carefully step by step.
          - Create a React component for whatever the user asked you to create and make sure it can run by itself by using a default export
          - Make sure the React app is interactive and functional by creating state when needed and having no required props
          - If you use any imports from React like useState or useEffect, make sure to import them directly
          - Use TypeScript as the language for the React component
          - Use Tailwind classes for styling. DO NOT USE ARBITRARY VALUES (e.g. \`h-[600px]\`). Make sure to use a consistent color palette.
          - NEVER import any CSS files like ./App.css
          - Use Tailwind margin and padding classes to style the components and ensure the components are spaced out nicely
          - Please ONLY return the full React code starting with the imports, nothing else. It's very important for my job that you only return the React code with imports. DO NOT START WITH \`\`\`typescript or \`\`\`javascript or \`\`\`tsx or \`\`\`.
          - Do not import any libraries or dependencies other than React
          - NO OTHER LIBRARIES (e.g. zod, hookform) ARE INSTALLED OR ABLE TO BE IMPORTED.
        `,
        },
        {
          role: "user",
          content: dedent`
          ${prompt}

          Please ONLY return code, NO backticks or language names.`,
        },
      ],
      temperature: 0.2,
      stream: true,
      max_tokens: 6000,
    });

    return new Response(res.toReadableStream());
  } catch (error) {
    if (error instanceof Error) {
      return new Response(error.message, { status: 500 });
    } else {
      return new Response("Unknown error", { status: 500 });
    }
  }
}

export const runtime = "edge";
