// The Vercel function at /mcp: carries each request to the server (server.js). The card comes built in (build.mjs).
import { serve } from '../server.js';

const card = () => process.env.BENTO_CARD || '';
// ChatGPT's directory checks the server is ours: the token it gives goes in OPENAI_APPS_CHALLENGE, served here
const handler = (req) =>
  new URL(req.url).pathname === '/.well-known/openai-apps-challenge'
    ? new Response(process.env.OPENAI_APPS_CHALLENGE || '', {
        status: process.env.OPENAI_APPS_CHALLENGE ? 200 : 404,
        headers: { 'content-type': 'text/plain' },
      })
    : serve(req, { card });

export const GET = handler;
export const POST = handler;
export const OPTIONS = handler;
