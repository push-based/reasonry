import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { createKeeperServer } from "../keeper.js";
import { createReaderServer } from "../reader.js";
import { createTools, createReaderTools } from "../../tools/index.js";
import { ENGINE_INFO } from "../../engine-info.js";

// Drives both servers through the MCP protocol, so a schema or prompt the SDK fails to
// register shows up here and not first in a client. Both transport halves come from the
// client package: the SDK's two InMemoryTransport copies don't link with each other.

const pkg = { name: "wikiphant", version: "0.0.0-test" };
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

describe("the Keeper server over MCP", () => {
  it("lists every tool with its field descriptions, answers calls and prompts, and sends instructions", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    client = await connect(createKeeperServer({ engine: ws.engine, pkg }));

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

    const prompt = await client.getPrompt({ name: "review-document", arguments: { id: "DEC-PROJ-0001" } });
    expect(prompt.messages[0].content).toMatchObject({ type: "text", text: expect.stringContaining("DEC-PROJ-0001") });

    expect(client.getInstructions()).toContain("get_config");
    expect(client.getInstructions()).not.toContain("The workspace is the");
  });

  it("names the workspace folder in the instructions when it started in a folder above it", async () => {
    ws = new TempWorkspace();
    client = await connect(createKeeperServer({ engine: ws.engine, pkg, startDir: dirname(ws.engine.root) }));
    expect(client.getInstructions()).toContain(`The workspace is the '${basename(ws.engine.root)}' folder.`);
  });
});

describe("the Reader server over MCP", () => {
  it("lists the Reader tools", async () => {
    ws = new TempWorkspace();
    client = await connect(createReaderServer({ engine: ws.engine, pkg }));
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(
      createReaderTools(ws.engine)
        .map(t => t.name)
        .sort(),
    );
  });
});

describe("ENGINE_INFO", () => {
  it("is the engine's own name and version, whatever the workspace's package.json says", () => {
    const own = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf-8"));
    expect(ENGINE_INFO).toEqual({ name: "wikiphant", version: own.version });
  });
});
