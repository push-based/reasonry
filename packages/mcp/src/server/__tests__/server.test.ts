import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { TempWorkspace } from "@docs-mcp/test-utils";
import { createInternalServer } from "../internal.js";
import { createExternalServer } from "../external.js";
import { createTools, createExternalTools } from "../../tools/index.js";
import { rebuildGraphTool } from "../../tools/rebuild-graph.js";
import { formatValidationReport } from "../../tools/validate.js";
import { ENGINE_INFO } from "../../engine-info.js";
import { validate } from "@docs-mcp/core/features/validate/run.js";
import { queryGraph } from "@docs-mcp/core/features/graph/query.js";

// Drives both servers through the MCP protocol, so a schema or prompt the SDK fails to
// register shows up here and not first in a client. Both transport halves come from the
// client package: the SDK's two InMemoryTransport copies don't link with each other.

const pkg = { name: "docs-mcp", version: "0.0.0-test" };
let ws: TempWorkspace;
let client: Client;
afterEach(async () => {
  await client?.close();
  ws.cleanup();
});

async function connect(server: { connect(t: InMemoryTransport): Promise<void> }): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const c = new Client({ name: "test", version: "1.0.0" });
  await c.connect(clientSide);
  return c;
}

describe("the internal server over MCP", () => {
  it("lists every tool with its field descriptions, answers calls and prompts, and sends instructions", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    client = await connect(createInternalServer({ engine: ws.engine, pkg }));

    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(
      createTools(ws.engine)
        .map(t => t.name)
        .sort(),
    );
    const described = tools.flatMap(t => Object.values(t.inputSchema.properties ?? {}));
    expect(described.some(p => typeof (p as { description?: unknown }).description === "string")).toBe(true);

    const res = await client.callTool({ name: "get_config", arguments: {} });
    expect(res.isError).toBeFalsy();

    const prompt = await client.getPrompt({ name: "review-document", arguments: { id: "ADR-PROJ-0001" } });
    expect(prompt.messages[0].content).toMatchObject({ type: "text", text: expect.stringContaining("ADR-PROJ-0001") });

    expect(client.getInstructions()).toContain("get_config");
  });
});

describe("the external server over MCP", () => {
  it("lists the external tools", async () => {
    ws = new TempWorkspace();
    client = await connect(createExternalServer({ engine: ws.engine, pkg }));
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(
      createExternalTools(ws.engine)
        .map(t => t.name)
        .sort(),
    );
  });
});

describe("tools with a widget", () => {
  function linkedWorkspace(): TempWorkspace {
    const w = new TempWorkspace();
    w.addInitiative("my-initiative", { prefix: "PROJ" });
    const common = { initiative: "my-initiative", tags: ["kind/decision"], date: "2026-01-01" };
    w.writeSource("my-initiative/decisions/ADR-PROJ-0001-a.md", {
      ...common,
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "A decision",
      summary: "A decision that rests on evidence.",
      status: "accepted",
      links: ["EVID-PROJ-0001"],
    });
    w.writeSource("my-initiative/evidence/EVID-PROJ-0001-b.md", {
      ...common,
      doc_type: "evidence",
      id: "EVID-PROJ-0001",
      title: "Some evidence",
      summary: "Evidence the decision rests on.",
      status: "active",
      links: [],
    });
    return w;
  }

  it.each([
    ["validate", "ui://docs-mcp/validate"],
    ["query_graph", "ui://docs-mcp/query-graph"],
  ])("%s links a readable widget that names no mutating tool", async (name, uri) => {
    ws = new TempWorkspace();
    client = await connect(createInternalServer({ engine: ws.engine, pkg }));

    const { tools } = await client.listTools();
    // oxlint-disable-next-line no-underscore-dangle -- the name of the MCP field
    expect(tools.find(t => t.name === name)?._meta?.ui).toEqual({ resourceUri: uri });

    const { contents } = await client.readResource({ uri });
    expect(contents[0]).toMatchObject({ uri, mimeType: "text/html;profile=mcp-app" });
    const html = (contents[0] as { text: string }).text;
    const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1] ?? "";
    expect(() => new Script(script)).not.toThrow();
    // The SVG namespace is an identifier, not a request.
    expect(html.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//);
    for (const tool of createTools(ws.engine).filter(t => !t.annotations?.readOnlyHint)) {
      expect(html).not.toContain(tool.name);
    }
  });

  it("leaves a tool without a widget with no _meta", async () => {
    ws = new TempWorkspace();
    client = await connect(createInternalServer({ engine: ws.engine, pkg }));
    const { tools } = await client.listTools();
    // oxlint-disable-next-line no-underscore-dangle -- the name of the MCP field
    expect(tools.find(t => t.name === "search")?._meta).toBeUndefined();
  });

  it("serves the graph widget on the external server", async () => {
    ws = new TempWorkspace();
    client = await connect(createExternalServer({ engine: ws.engine, pkg }));
    const { contents } = await client.readResource({ uri: "ui://docs-mcp/query-graph" });
    expect(contents[0].mimeType).toBe("text/html;profile=mcp-app");
  });

  it("keeps the validate text as the report and adds nothing to the result", async () => {
    ws = linkedWorkspace();
    client = await connect(createInternalServer({ engine: ws.engine, pkg }));
    const res = await client.callTool({ name: "validate", arguments: { target: "source" } });
    const report = formatValidationReport("source", await validate(ws.engine, "source"));
    expect(res.content).toEqual([{ type: "text", text: report }]);
    expect(res).not.toHaveProperty("structuredContent");
  });

  it("keeps the query_graph text and adds the result with the documents and links as structuredContent", async () => {
    ws = linkedWorkspace();
    await rebuildGraphTool(ws.engine).handler({});
    client = await connect(createInternalServer({ engine: ws.engine, pkg }));
    const res = await client.callTool({
      name: "query_graph",
      arguments: { command: "ancestors", id: "ADR-PROJ-0001" },
    });
    const result = await queryGraph(ws.engine, "ancestors", { id: "ADR-PROJ-0001" });
    expect(res.content).toEqual([{ type: "text", text: JSON.stringify(result, null, 2) }]);
    const { graph_view: view, ...rest } = res.structuredContent as {
      graph_view: { nodes: { id: string }[]; edges: { source: string; target: string }[] };
    };
    expect(rest).toEqual(result);
    expect(view.nodes.map(n => n.id).sort()).toEqual(["ADR-PROJ-0001", "EVID-PROJ-0001"]);
    expect(view.edges).toContainEqual(expect.objectContaining({ source: "ADR-PROJ-0001", target: "EVID-PROJ-0001" }));
    const { tools } = await client.listTools();
    expect(tools.find(t => t.name === "query_graph")).not.toHaveProperty("outputSchema");
  });
});

describe("ENGINE_INFO", () => {
  it("is the engine's own name and version, whatever the workspace's package.json says", () => {
    const own = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf-8"));
    expect(ENGINE_INFO).toEqual({ name: "docs-mcp", version: own.version });
  });
});
