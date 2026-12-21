// A stand-in chat host for the card (dev only): the official MCP Apps host bridge, a real MCP client to the server,
// and the card in a sandboxed iframe, the way ChatGPT and Claude load it. ?tool=take_apart&repo=expressjs/express
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const q = new URLSearchParams(location.search);
const tool = q.get('tool') || 'take_apart';
const theme = q.get('theme') || 'light';
const args = JSON.parse(q.get('args') || '{}');
document.documentElement.dataset.theme = theme;
// (for a recording, ?type=1: the question is typed out first, as someone would)
const askEl = document.getElementById('ask');
const asking = q.get('ask') || '';
if (q.get('type')) {
  document.querySelector('.used').style.visibility = 'hidden';
  for (let i = 1; i <= asking.length; i++) {
    askEl.textContent = asking.slice(0, i);
    await new Promise((r) => setTimeout(r, 28));
  }
  await new Promise((r) => setTimeout(r, 400));
  document.querySelector('.used').style.visibility = '';
} else askEl.textContent = asking;
window.opened = [];

const client = new Client({ name: 'bento-harness', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', location.origin)));
const html = (await client.readResource({ uri: 'ui://bento/card.html' })).contents[0].text;

const frame = document.getElementById('card');
frame.setAttribute('sandbox', 'allow-scripts');

// (the card's own tool calls are passed to the server by hand: the bridge's automatic forwarding wants the exact
// MCP SDK version it was built with)
const bridge = new AppBridge(
  null,
  { name: 'Harness', version: '1.0.0' },
  { openLinks: {}, serverTools: {}, message: { text: {} }, updateModelContext: { text: {} } },
  {
    hostContext: { theme, displayMode: 'inline' },
  },
);
bridge.oncalltool = (params) => client.callTool(params);
// (what the card says to the chat: a message it sends, and what it tells the AI)
window.sent = [];
window.told = [];
bridge.onmessage = async ({ content }) => {
  window.sent.push(content?.[0]?.text);
  const b = document.createElement('p');
  b.className = 'me';
  b.textContent = content?.[0]?.text || '';
  document.body.append(b);
  return {};
};
bridge.onupdatemodelcontext = async ({ content }) => {
  window.told.push(content?.[0]?.text);
  return {};
};
bridge.onsizechange = ({ height }) => height && (frame.style.height = `${height}px`);
bridge.onopenlink = async ({ url }) => {
  window.opened.push(url);
  return {};
};
bridge.oninitialized = async () => {
  bridge.sendToolInput({ arguments: args });
  const res = await client.callTool({ name: tool, arguments: args });
  bridge.sendToolResult(res);
  window.done = true;
};
// (listening before the card loads, as a host does: its first message is its hello)
await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
frame.srcdoc = html;
