# Use kb-kit in another harness

kb-kit runs in Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro as well as in Claude
Code. The skills and the engine are the same. The installation and a few behaviors differ, and
this guide lists them.

Claude Code is the only harness that the kb-kit team checks on every change. For the others, the
installer's self-test proves that the files are written, and the check in this guide shows whether
your harness reads them.

## Install kb-kit for the harness

The `kb-kit install` command copies the skills into the project and registers the `docs-mcp`
server in the harness's own file. For the command and the files that each harness gets, see
[Install for other harnesses](../../plugins/kb-kit/README.md#install-for-other-harnesses) in the
plugin README. Then make the engine reachable from the folder: see
[Make the engine available](install-kb-kit.md#make-the-engine-available).

To update kb-kit, run `kb-kit install` again after you pull the clone.

## Run a skill

The documentation writes each skill as `/kb-kit:SKILL_NAME`, which is the form in Claude Code. In
another harness, the skills are folders in `.agents/skills/`, or in `.kiro/skills/` for Kiro, and
the harness loads a skill by its name. Ask for the skill in plain words, with the same argument:

```text
Use the maintain-source skill: intake source/raw/2026-01-19-review-turnaround-notes.md
```

## Differences to expect

These behaviors depend on the harness:

- **Workspace rules.** The skills read the writing rules from the workspace's `AGENTS.md` file.
  Gemini CLI loads the file only when its `context.fileName` setting lists it, and GitHub Copilot
  in VS Code only with the `chat.useAgentsMdFile` setting turned on.
- **Server registration.** Codex reads the `docs-mcp` entry in `.codex/config.toml` only in a
  project that you marked as trusted.
- **Subagents.** A skill hands its focused reading to a subagent with a brief. In a harness
  without subagents, the agent follows the brief itself in the same conversation, so a long pass
  uses more of the conversation's context.
- **Server instructions.** The `docs-mcp` server tells the agent to load the engine's
  `corpus-maintenance` guide before it changes a document. Some harnesses drop a server's
  instructions, so the descriptions of the tools that change documents carry the same pointer.
- **Questions.** The skills ask one question at a time. In a harness without a tool for asking
  questions, each question arrives as a chat message, and you answer in the chat.

## Check that the harness reads kb-kit

After the installation, open the harness in the knowledge base's folder and ask the agent for
each of these:

1. The list of kb-kit skills. The agent names 6 skills.
2. The tools of the `docs-mcp` server. The server is connected and has 16 tools.
3. The workspace's writing rules. The agent quotes the section "When you write" of `AGENTS.md`.
4. How to change a document. The agent calls `get_skill` with `corpus-maintenance`.

If an item fails, see [Troubleshoot kb-kit](troubleshoot.md). For the full checklist that the
kb-kit team uses, see [Check a harness](../../CONTRIBUTING.md#check-a-harness) in the contributor
guide.
