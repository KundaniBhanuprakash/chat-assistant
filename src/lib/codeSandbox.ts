/**
 * Browser sandbox runner.
 *
 * Builds a self-contained document from an HTML/CSS/JS snippet and runs it in
 * a sandboxed <iframe>. The iframe gets no same-origin access and no storage;
 * it reports console output back to the parent through postMessage.
 */

export type ConsoleMethod = "log" | "info" | "warn" | "error";

export interface ConsoleEntry {
  id: string;
  method: ConsoleMethod;
  text: string;
  at: number;
}

const SANDBOX_SOURCE = "cta-sandbox";

export const SANDBOX_IFRAME_ATTRS = {
  sandbox: "allow-scripts allow-forms allow-modals allow-popups",
  title: "Code preview",
};

const BRIDGE_SCRIPT = `
(function () {
  var SOURCE = ${JSON.stringify(SANDBOX_SOURCE)};
  var MAX_TEXT = 20000;
  function fmt(value) {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.stack || (value.name + ": " + value.message);
    try { return JSON.stringify(value, null, 2); } catch (e) { return String(value); }
  }
  function send(method, args) {
    var text = Array.prototype.map.call(args, fmt).join(" ");
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + " … [truncated]";
    try { parent.postMessage({ source: SOURCE, method: method, text: text }, "*"); } catch (e) {}
  }
  ["log", "info", "warn", "error"].forEach(function (m) {
    var original = console[m].bind(console);
    console[m] = function () { send(m, arguments); original.apply(null, arguments); };
  });
  window.addEventListener("error", function (e) {
    send("error", [e.message + (e.lineno ? " (line " + e.lineno + ")" : "")]);
  });
  window.addEventListener("unhandledrejection", function (e) {
    var reason = e.reason;
    send("error", ["Unhandled promise rejection: " + (reason && reason.message ? reason.message : String(reason))]);
  });
  parent.postMessage({ source: SOURCE, method: "ready", text: "" }, "*");
})();
`;

/** Builds the full document that is written into the sandboxed iframe. */
export const buildSandboxDocument = (html: string, css: string, js: string): string => {
  const escaped = (code: string) =>
    code.replace(/<\/script/gi, "<\\/script");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
${css}
</style>
<script>${BRIDGE_SCRIPT}</script>
</head>
<body>
${html}
<script>
try {
${escaped(js)}
} catch (e) { console.error(e); }
</script>
</body>
</html>`;
};

/** True when a postMessage event came from our sandboxed iframe. */
export const isSandboxMessage = (data: unknown): data is { method: ConsoleMethod; text: string } => {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { source?: unknown }).source === SANDBOX_SOURCE &&
    typeof (data as { method?: unknown }).method === "string" &&
    (data as { method: string }).method !== "ready"
  );
};

export const MAX_SNIPPET_CHARS = 200_000;

export const DEFAULT_SNIPPET_HTML = `<div class="card">
  <h1>Hello, sandbox</h1>
  <button id="go">Run</button>
  <p id="out"></p>
</div>`;

export const DEFAULT_SNIPPET_CSS = `body {
  font-family: system-ui, sans-serif;
  display: grid;
  place-items: center;
  min-height: 100vh;
  margin: 0;
  background: #101018;
  color: #e8e8f0;
}
.card { text-align: center; padding: 2rem; border-radius: 1rem; background: #1a1a26; }
button { padding: 0.5rem 1.25rem; border-radius: 0.5rem; border: 0; cursor: pointer; }`;

export const DEFAULT_SNIPPET_JS = `document.getElementById("go").addEventListener("click", () => {
  document.getElementById("out").textContent = "Clicked at " + new Date().toLocaleTimeString();
  console.log("Button clicked");
});`;

export const DEFAULT_SNIPPET_TITLE = "My first snippet";
