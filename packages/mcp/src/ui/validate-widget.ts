import { widgetPage } from "./page.js";

const CSS = String.raw`
.bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 8px; }
.bar .fill { flex: 1; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 5px 6px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
th { color: var(--muted); font-weight: 600; }
td.msg { overflow-wrap: anywhere; }
td.file { overflow-wrap: anywhere; max-width: 240px; }
.link { all: unset; color: var(--accent); cursor: pointer; text-decoration: underline; }
.link:focus-visible { outline: 2px solid var(--accent); }
.error { font-weight: 600; }
#doc pre { max-height: 320px; overflow: auto; }
`;

// The widget reads the tool's text report, the one channel every host delivers. A report line that
// holds a line break splits there.
const SCRIPT = String.raw`
const TYPE_LABELS = {
  "Source Issues": "Source",
  "Wiki Issues": "Wiki",
  "Cross-Reference Issues": "Cross-reference",
  "Initiative Manifest Issues": "Initiative",
};
const severityOf = part => (part.startsWith("❌") ? "error" : "warning");
const messageOf = part => part.replace(/^(❌|⚠️) /, "");

function parseReport(text) {
  const findings = [];
  let type = null;
  for (const line of text.split("\n")) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) { type = TYPE_LABELS[heading[1]] || heading[1]; continue; }
    const item = /^- \*\*(.+?)\*\*: (.*)$/.exec(line);
    if (item && type) {
      for (const part of item[2].split(/; (?=❌ |⚠️ )/)) {
        findings.push({ file: item[1], type, severity: severityOf(part), message: messageOf(part) });
      }
    } else if (line.startsWith("⚠️ ")) {
      findings.push({ file: null, type: "Host", severity: "warning", message: messageOf(line) });
    }
  }
  return findings;
}

// The report names files, and read_document takes IDs. A wrong guess shows the tool's error.
function documentId(file) {
  if (!file || !file.endsWith(".md")) return null;
  const stem = file.slice(0, -3);
  if (stem.startsWith("wiki/")) return stem;
  const base = stem.split("/").pop();
  const numbered = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*?-\d+/.exec(base);
  if (numbered) return numbered[0];
  const initiative = /initiatives\/([^/]+)\//.exec(file);
  return initiative ? initiative[1] + "/" + base : base;
}

function openDocument(id, panel) {
  panel.hidden = false;
  panel.replaceChildren(el("span", { className: "muted", textContent: "Reading " + id + "." }));
  request("tools/call", { name: "read_document", arguments: { id } }).then(
    result => panel.replaceChildren(el("pre", { textContent: resultText(result) })),
    error => panel.replaceChildren(el("span", { textContent: "The host refused the read: " + error.message })),
  );
}

function selectOf(label, values, onChange) {
  const options = values.map(v => el("option", { value: v, textContent: v }));
  const select = el("select", { onchange: onChange }, el("option", { value: "", textContent: "All" }), ...options);
  return { select, node: el("label", {}, label + " ", select) };
}

function onToolResult(result) {
  const text = resultText(result);
  const findings = result.isError ? [] : parseReport(text);
  if (!findings.length) {
    app.replaceChildren(el("pre", { textContent: text }));
    return;
  }
  const selected = new Set();
  const body = el("tbody");
  const doc = el("div", { id: "doc", className: "panel", hidden: true });
  const status = el("span", { className: "muted", role: "status" });
  const fix = el("button", { type: "button", onclick: sendSelected });
  const all = el("input", { type: "checkbox", ariaLabel: "Select all shown findings", onchange: selectShown });
  const severity = selectOf("Severity", ["error", "warning"], draw);
  const type = selectOf("Type", [...new Set(findings.map(f => f.type))], draw);

  const shown = () => findings.map((f, i) => i).filter(i =>
    (!severity.select.value || findings[i].severity === severity.select.value) &&
    (!type.select.value || findings[i].type === type.select.value));

  function selectShown() {
    for (const i of shown()) all.checked ? selected.add(i) : selected.delete(i);
    draw();
  }

  function sendSelected() {
    const lines = [...selected].sort((a, b) => a - b).map(i => {
      const f = findings[i];
      return "- " + (f.file || "(workspace)") + " [" + f.type + ", " + f.severity + "]: " + f.message;
    });
    const words = "Fix these findings from the validation report:\n" + lines.join("\n");
    fix.disabled = true;
    status.textContent = "Sending to the host.";
    request("ui/message", { role: "user", content: [{ type: "text", text: words }] }).then(
      answer => { status.textContent = "Host answered: " + JSON.stringify(answer); draw(); },
      error => { status.textContent = "The host refused the message: " + error.message; draw(); },
    );
  }

  function row(i) {
    const f = findings[i];
    const box = el("input", {
      type: "checkbox",
      checked: selected.has(i),
      ariaLabel: "Select finding " + (i + 1),
      onchange: () => { box.checked ? selected.add(i) : selected.delete(i); draw(); },
    });
    const id = documentId(f.file);
    const file = id
      ? el("button", { type: "button", className: "link", title: f.file, textContent: f.file.split("/").pop(), onclick: () => openDocument(id, doc) })
      : (f.file || "(workspace)");
    return el("tr", {},
      el("td", {}, box),
      el("td", { className: f.severity }, f.severity === "error" ? "Error" : "Warning"),
      el("td", {}, f.type),
      el("td", { className: "file" }, file),
      el("td", { className: "msg" }, f.message));
  }

  function draw() {
    const visible = shown();
    body.replaceChildren(...visible.map(row));
    all.checked = visible.length > 0 && visible.every(i => selected.has(i));
    fix.textContent = "Ask the agent to fix " + selected.size + " selected";
    fix.disabled = selected.size === 0;
  }

  const errors = findings.filter(f => f.severity === "error").length;
  const count = (n, noun) => n + " " + noun + (n === 1 ? "" : "s");
  const summary = count(findings.length, "finding") + ": " + count(errors, "error") + ", " + count(findings.length - errors, "warning");
  const head = el("tr", {}, el("th", {}, all), ...["Severity", "Type", "File", "Message"].map(h => el("th", { textContent: h })));
  app.replaceChildren(
    el("div", { className: "bar" }, el("strong", { textContent: summary }), severity.node, type.node, el("span", { className: "fill" }), fix),
    el("table", {}, el("thead", {}, head), body),
    el("div", { className: "bar" }, status),
    doc,
  );
  draw();
}
`;

export const validateWidget = widgetPage("Validation findings", CSS, SCRIPT);
