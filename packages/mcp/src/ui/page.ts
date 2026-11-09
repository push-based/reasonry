/**
 * The frame both widgets share: the theme, the MCP Apps handshake over `postMessage`, and a DOM
 * helper. A widget supplies `onToolResult(result)`. Text from the corpus reaches the page only
 * through `textContent`, so a document can't inject markup into a widget.
 */

const BASE_CSS = String.raw`
:root {
  color-scheme: light dark;
  --bg: var(--color-background-primary, light-dark(#fcfcfb, #1a1a19));
  --raised: var(--color-background-secondary, light-dark(#f1f0ec, #262624));
  --fg: var(--color-text-primary, light-dark(#0b0b0b, #f0efec));
  --muted: var(--color-text-secondary, light-dark(#52514e, #c3c2b7));
  --line: var(--color-border-primary, light-dark(#dedcd5, #41403c));
  --accent: light-dark(#1c5fb0, #7db2f0);
}
* { box-sizing: border-box; }
body { margin: 0; padding: 12px; background: var(--bg); color: var(--fg); font: 13px/1.45 system-ui, sans-serif; }
button, select { font: inherit; color: var(--fg); background: var(--raised); border: 1px solid var(--line); border-radius: 6px; padding: 3px 8px; }
button:disabled { opacity: 0.55; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; font: 12px/1.45 ui-monospace, monospace; }
.muted { color: var(--muted); }
.panel { margin-top: 10px; padding: 10px; background: var(--raised); border: 1px solid var(--line); border-radius: 8px; }
`;

const BRIDGE = String.raw`
const pending = new Map();
let nextId = 1;
const send = message => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
const notify = (method, params) => send({ method, params });
const request = (method, params) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  send({ id, method, params });
});
function applyHostContext(context) {
  if (!context) return;
  const root = document.documentElement;
  if (context.theme === "light" || context.theme === "dark") root.style.colorScheme = context.theme;
  const variables = (context.styles && context.styles.variables) || {};
  for (const name in variables) if (variables[name]) root.style.setProperty(name, variables[name]);
}
window.addEventListener("message", event => {
  const message = event.data;
  if (event.source !== parent || !message || message.jsonrpc !== "2.0") return;
  if (message.method === "ui/notifications/tool-result") return onToolResult(message.params);
  if (message.method === "ui/notifications/host-context-changed") return applyHostContext(message.params);
  if (message.method && message.id !== undefined) return send({ id: message.id, result: {} });
  const call = pending.get(message.id);
  if (!call) return;
  pending.delete(message.id);
  if (message.error) call.reject(new Error(message.error.message));
  else call.resolve(message.result);
});
request("ui/initialize", {
  protocolVersion: "2026-01-26",
  appInfo: { name: "docs-mcp-widget", version: "1.0.0" },
  appCapabilities: {},
}).then(result => {
  applyHostContext(result.hostContext);
  notify("ui/notifications/initialized", {});
});
new ResizeObserver(() => {
  notify("ui/notifications/size-changed", { height: Math.ceil(document.body.getBoundingClientRect().height) });
}).observe(document.body);

const resultText = result => {
  const block = (result.content || []).find(part => part.type === "text");
  return block ? block.text : "";
};
function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const app = document.getElementById("app");
`;

export function widgetPage(title: string, css: string, script: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>${BASE_CSS}${css}</style>
</head>
<body>
<div id="app"><span class="muted">Waiting for the tool result.</span></div>
<script>${BRIDGE}${script}</script>
</body>
</html>
`;
}
