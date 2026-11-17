# Install Wikiphant

Wikiphant has two parts, and a knowledge base needs both. The plugin gives your AI coding tool the
skills. The Wikiphant engine checks the files and serves them to the tool. The plugin starts the
engine, and your tool lists it as the `wikiphant-keeper` server. This guide installs both parts,
checks them, updates them, and removes them.

## Before you begin

Make sure that you have the following:

- Node.js 22.18 or later.
- git.
- Claude Code, or another AI coding tool that Wikiphant supports: Codex, GitHub Copilot, Cursor,
  Gemini CLI, OpenCode, or Kiro.

The commands in this documentation use a POSIX shell, and they are tested on macOS. On Windows,
run Wikiphant in Windows Subsystem for Linux (WSL).

## Install the plugin in Claude Code

To install Wikiphant for one knowledge base, follow these steps:

1. Add the Wikiphant repository as a marketplace. You do this once on each machine:

   ```bash
   claude plugin marketplace add push-based/wikiphant
   ```

2. In the knowledge base's folder, install the plugin with project scope. The command turns the
   plugin on for that folder only, with an `enabledPlugins` entry in the folder's
   `.claude/settings.json` file:

   ```bash
   claude plugin install wikiphant@wikiphant --scope project
   ```

3. Start Claude Code in the folder. Each skill runs as `/wikiphant:SKILL_NAME`, such as
   `/wikiphant:maintain-source`.

## Install Wikiphant in another AI coding tool

The plugin is for Claude Code. For Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro,
the `wikiphant-skills` command copies the skills into the knowledge base's folder and registers the
`wikiphant-keeper` server in the tool's own configuration file. For the steps, see
[Use Wikiphant in another harness](use-wikiphant-in-another-harness.md).

## How the plugin starts the engine

You don't install the engine. The plugin starts it with `npx -y @push-based/wikiphant@1 serve` in
the knowledge base's folder, and npx fetches the package from npm. The commands in this
documentation start the engine the same way, such as `npx -y @push-based/wikiphant@1 check`.

If the folder has an engine of major version 1 in its `node_modules` folder, npx runs that engine
and fetches nothing. To choose the engine release yourself, install the package in the knowledge
base's folder:

```bash
npm install --save-dev @push-based/wikiphant@1
```

## Check the installation

Check the engine first, and then the connection from your AI coding tool:

1. In the knowledge base's folder, print the engine's version. The command prints a version that
   starts with `1`, such as `1.0.0`:

   ```bash
   npx -y @push-based/wikiphant@1 --version
   ```

2. If the folder is a knowledge base, start your AI coding tool in it, and ask the agent which
   initiatives the knowledge base has. The agent lists them, or answers that there are none. Either
   answer shows that the tool reaches the engine, and that the engine reads your folder.

If the folder isn't a knowledge base yet, create one first: see
[Build your first knowledge base](../tutorials/first-knowledge-base.md). If a check fails, see
[Troubleshoot Wikiphant](troubleshoot.md).

## Update Wikiphant

The plugin and the engine update separately.

To update the plugin in Claude Code, refresh the marketplace, and then update the plugin:

```bash
claude plugin marketplace update wikiphant
```

```bash
claude plugin update wikiphant@wikiphant
```

To update Wikiphant in another AI coding tool, run the `install` command of
[Use Wikiphant in another harness](use-wikiphant-in-another-harness.md) again. The command replaces
the skills and the server entry that it wrote earlier, and keeps every other entry in a shared
file.

To update an engine that you installed in the knowledge base's folder, update the package. Then
restart the `wikiphant-keeper` server in your AI coding tool, because a running server keeps the
earlier release:

```bash
npm update @push-based/wikiphant
```

If the engine's major version changes, update the plugin too, because the plugin starts the engine
by its major version. A major version can also change the configuration that the engine reads. The
engine then refuses the knowledge base and names the command that brings it up to date,
`wikiphant migrate`: see
[The wikiphant command](../reference/commands-and-tools.md#the-wikiphant-command).

## Remove Wikiphant

A knowledge base is a folder of Markdown files, and it stays readable without Wikiphant. Removing
Wikiphant removes the skills and the server, and changes no document.

To remove the plugin from one knowledge base in Claude Code, uninstall it with project scope in
that folder:

```bash
claude plugin uninstall wikiphant@wikiphant --scope project
```

To remove the marketplace from your machine too, remove it by name:

```bash
claude plugin marketplace remove wikiphant
```

In another AI coding tool, the `wikiphant-skills` command has no uninstall form. Delete the 6 skill
folders that the command copied to `.agents/skills/`, or to `.kiro/skills/` for Kiro, and delete the
`wikiphant-keeper` entry from the tool's configuration file. For the file of each tool, see [Install
Wikiphant for the harness](use-wikiphant-in-another-harness.md#install-wikiphant-for-the-harness).

To remove an engine that you installed in the knowledge base's folder, uninstall the package:

```bash
npm uninstall @push-based/wikiphant
```
