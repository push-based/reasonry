# Connect a consumer repository

A consumer repository is a project whose agent consults the knowledge base while it works, such as
an application that must follow the team's decisions. The consumer's agent connects to the
external server. Through it, the agent can search and read the knowledge base, and the only change
it can make is to file a report.

The external server offers 9 tools and none of the tools that change documents. For the list, see
[MCP servers and tools](../reference/commands-and-tools.md#mcp-servers-and-tools).

## Before you begin

Make sure that the machine that runs the consumer's agent has the following:

- A clone of the knowledge base. The server reads the files in that clone.
- The engine, reachable from the clone: see
  [Make the engine available](install-kb-kit.md#make-the-engine-available).

The consumer needs no kb-kit plugin. The skills are for the people who maintain the knowledge
base.

## Register the external server

The server reads the workspace in its working directory, so the registration changes to the
knowledge base's folder before it starts the server.

1. Add the server to the consumer repository's MCP configuration. For Claude Code, that is the
   `.mcp.json` file at the repository's root. This entry starts the external server on macOS and
   Linux:

   ```json
   {
     "mcpServers": {
       "team-kb": {
         "command": "sh",
         "args": ["-c", "cd KB_DIR && exec npx -y @docs-mcp/cli@3 serve --external"]
       }
     }
   }
   ```

   Replace `KB_DIR` with the absolute path of the knowledge base's clone, and `team-kb` with the
   name that the consumer's agent uses for the server.
2. Restart the agent in the consumer repository, and approve the server when the harness asks.
3. Ask the agent which initiatives the knowledge base has. The agent calls `get_config` and lists
   them.

**Note:** The `--config` flag names a configuration file. It doesn't change the folder that the
server reads, so a registration that only passes `--config` serves an empty knowledge base.

## Tell the consumer's agent when to consult the knowledge base

A connected server doesn't make an agent use it. The activation stanza does: a short rule in the
consumer's always-loaded instructions that names the domains the knowledge base covers.

1. Ask the consumer's agent to call `get_activation` with the initiatives that the repository
   consumes. The tool returns a stanza built from each initiative's `domain`, such as this one:

   ```markdown
   ## Knowledge base

   **KB-01.** Before work in one of these domains, consult the knowledge base first and ground
   the work in what it says:

   - `team-tooling`: Choosing and changing the team's development tools and working agreements.

   Before that work, call the knowledge base's `get_skill` tool with `corpus-navigation`. It says
   how to search, how far to trust what you find, and when to report a problem.
   ```

2. Have the agent save the stanza in the consumer repository's `AGENTS.md` file, or in the file
   that its harness loads in every session. The tool changes nothing itself.
3. Commit the file.

If the stanza reads too broadly or too narrowly, change the initiative's `domain` in its
`initiative.json` file, and get the stanza again.

## Collect the reports

When the consumer's agent finds that the code and a decision disagree, that two documents
contradict each other, or that a decision has no evidence, it files a report with the
`report_issue` tool. The tool writes a file to `source/reports/` in the knowledge base's clone on
that machine.

A report reaches the maintainers through git, like every other change. Commit the report in the
clone and push it, or open a pull request. The maintainers then rule on it: see
[Close a report](record-and-accept-a-decision.md#close-a-report).

## Keep the clone current

The server reads the files as they are on disk. To give the consumer's agent the current
decisions, pull the knowledge base's clone on a regular schedule, and after the maintainers
announce a change that affects the consumer.
