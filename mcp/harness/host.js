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
document.getElementById('ask').textContent = q.get('ask') || '';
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
  { openLinks: {}, serverTools: {} },
  {
    hostContext: { theme, displayMode: 'inline' },
  },
);
bridge.oncalltool = (params) => client.callTool(params);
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
