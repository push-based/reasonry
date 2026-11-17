# Use Wikiphant in another harness

Wikiphant runs in Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro as well as in Claude
Code. The `wikiphant-skills` command calls each of these AI coding tools a harness, and this guide
does the same. The skills and the engine are the same in every harness. The installation and a few
behaviors differ.

Claude Code is the only harness that the Wikiphant team checks on every change. For the others, run
the check at the end of this guide to see whether your harness reads what the command wrote.

## Install Wikiphant for the harness

The `wikiphant-skills` command runs from a clone of the Wikiphant repository. In these steps,
replace `WIKIPHANT_DIR` with the path of the clone.

1. In the knowledge base's folder, make the engine available: see
   [Make the engine available](install-wikiphant.md#make-the-engine-available). The first two steps
   of that section create the clone.
2. List the harnesses that the command supports. Each line starts with the name of a target, and
   names the files that the target gets:

   ```bash
   node WIKIPHANT_DIR/plugins/wikiphant/bin/wikiphant-skills.mjs targets
   ```

   ```text
   codex     skills in .agents/skills, server in .codex/config.toml
   copilot   skills in .agents/skills, server in .vscode/mcp.json
   cursor    skills in .agents/skills, server in .cursor/mcp.json
   gemini    skills in .agents/skills, server in .gemini/settings.json
   opencode  skills in .agents/skills, server in opencode.json
   kiro      skills in .kiro/skills, server in .kiro/settings/mcp.json
   ```

3. In the knowledge base's folder, install Wikiphant. Replace `TARGET` with the name of your target,
   or with several names separated by commas:

   ```bash
   node WIKIPHANT_DIR/plugins/wikiphant/bin/wikiphant-skills.mjs install --target TARGET
   ```

   The command lists what it wrote. For the `codex` target, the list looks like this:

   ```text
   == codex → /path/to/team-kb
      .agents/skills/bootstrap-initiative/
      .agents/skills/maintain-knowledge/
      .agents/skills/maintain-source/
      .agents/skills/migrate-initiative/
      .agents/skills/research-topic/
      .agents/skills/sweep-corpus/
      .codex/config.toml
      Codex reads .codex/config.toml in trusted projects only.
   ```

If the folder isn't a knowledge base yet, the command creates one first with `wikiphant init`. To
see the list without writing a file, add `--dry-run`. For the entry that the command writes in
each file, see
[Install for other harnesses](../../plugins/wikiphant/README.md#install-for-other-harnesses) in the
plugin README.

To update Wikiphant, pull the clone and run the `install` command again. The command replaces the
skills and the `wikiphant-keeper` entry that it wrote earlier, and keeps every other entry in the
file.

## Run a skill

The documentation writes each skill as `/wikiphant:SKILL_NAME`, which is the form in Claude Code. In
another harness, the skills are folders in `.agents/skills/`, or in `.kiro/skills/` for Kiro, and
the harness loads a skill by its name. Ask for the skill in plain words, with the same argument:

```text
Use the maintain-source skill: intake source/raw/2026-01-19-review-turnaround-notes.md
```

## Differences to expect

These behaviors depend on the harness:

- **Rules for agents.** The skills read the writing rules from the knowledge base's `AGENTS.md`
  file. Gemini CLI loads the file only when its `context.fileName` setting lists it, and GitHub
  Copilot in VS Code only with the `chat.useAgentsMdFile` setting turned on.
- **Trusted projects.** Codex reads the `wikiphant-keeper` entry in `.codex/config.toml` only in a
  project that you marked as trusted.
- **Second agent.** In Claude Code, a skill hands focused reading to a second agent that can only
  read. In a harness without such agents, the same agent does that reading in your conversation,
  so a long task, such as a review pass, uses more of the conversation's context.
- **Questions.** In a harness without a tool for asking questions, each question from a skill
  arrives as a chat message, and you answer in the chat.

## Check that the harness reads Wikiphant

After the installation, open the harness in the knowledge base's folder, and follow these steps:

1. Ask for the list of Wikiphant skills. The agent names 6 skills: `bootstrap-initiative`,
   `maintain-source`, `research-topic`, `sweep-corpus`, `maintain-knowledge`, and
   `migrate-initiative`.
2. Ask for the tools of the `wikiphant-keeper` server. The agent lists 16 tools, such as
   `get_config`, `search`, and `validate`.
3. Ask for the knowledge base's writing rules. The agent quotes the "When you write" section of
   the `AGENTS.md` file.
4. Ask how to change a document. Before the agent answers, it loads the engine's
   `corpus-maintenance` guide with the `get_skill` tool.

If an item fails, see [Troubleshoot Wikiphant](troubleshoot.md). For the full checklist that the
Wikiphant team uses, see [Check a harness](../../CONTRIBUTING.md#check-a-harness) in the contributor
guide.
