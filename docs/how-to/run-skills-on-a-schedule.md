# Run skills on a schedule

Some work on a knowledge base repeats: a weekly review pass, or a daily look at the material that
arrived. You can start that work from a scheduler with a headless run of Claude Code. A headless
run has nobody to answer questions, so it reports and proposes, and a person decides afterward in
an interactive session.

## How a scheduled run differs

Every kb-kit skill stops to ask you before it changes a status or writes a document. In a
headless run, nobody answers. Plan the run around that limit:

- The scheduled run finds and reports. Its prompt tells the agent to follow the procedure up to
  the first question, report every finding with its sources, and stop.
- A person reads the report, starts an interactive session, and runs the same skill to decide and
  apply.

Don't ask a headless run to accept decisions or to apply a plan. An acceptance without a person's
answer defeats the challenge gate.

## Write the prompt

Save the prompt as a file in the knowledge base, such as `scripts/weekly-pass-prompt.md`. State
the limits first, and then the task. This prompt runs the first step of the review pass for one
initiative:

```text
This is an unattended run in a knowledge base. Nobody can answer questions. Follow the procedure
up to the point where it asks the person a question, then report every finding with the document IDs
and the quotes it rests on, and stop. Don't write, change, or delete any file.

Run /kb-kit:sweep-corpus with only step 1, open decisions, for the initiative team-tooling. The
previous pass was on 2026-01-12.
```

Name the steps and the initiatives that the run covers. A full pass over a large knowledge base
takes long and costs more than a narrow one. If the task depends on the date of the previous
pass, put the date in the prompt, or let the script that starts the run fill it in.

## Start the run

A headless run needs the plugin from a folder on disk, access to that folder for the skills'
briefs, and permission to call the `docs-mcp` tools.

In the knowledge base's folder, start the run. Replace `KB_KIT_DIR` with the path of a clone of
the kb-kit repository, `PROMPT_FILE` with the prompt's path, and `REPORT_FILE` with the path for
the report:

```bash
claude -p --plugin-dir KB_KIT_DIR/plugins/kb-kit --add-dir KB_KIT_DIR/plugins/kb-kit --allowedTools mcp__plugin_kb-kit_docs-mcp --max-budget-usd 5 < PROMPT_FILE > REPORT_FILE
```

The options do the following:

- `--plugin-dir` loads kb-kit from the clone. A headless run doesn't prompt to install a plugin.
- `--add-dir` lets the run read the briefs in the plugin's folder, which is outside the knowledge
  base.
- `--allowedTools` approves the tools of the plugin's `docs-mcp` server, so that the run doesn't
  stop at a permission prompt.
- `--max-budget-usd` caps what the run can spend.

The engine must be reachable from the folder: see
[Make the engine available](install-kb-kit.md#make-the-engine-available).

## Schedule the run

Use the scheduler that you have: cron, a scheduled workflow in continuous integration, or the
scheduled tasks of your AI coding tool. For example, this crontab entry starts a script every
Monday at 9 AM. Replace `KB_DIR` with the knowledge base's path:

```text
0 9 * * 1 cd KB_DIR && ./scripts/weekly-pass.sh
```

Put the `claude` command from the preceding section in the script. A scheduler starts with a
small environment, so give the script the full paths of `claude` and `node`, or set `PATH` in it.

## Check what the run did

The approved tools include the ones that change documents, and the prompt is the only thing that
keeps the run from calling them. After each run, confirm that the working tree is unchanged. The
command prints nothing for a run that wrote no file:

```bash
git status --short
```

For a stricter setup, run the scheduled job in a copy of the knowledge base, such as a separate
clone or a git worktree, and never in the folder where people work.

## Act on the report

Read the report, and then run the skill in an interactive session with the same scope. The agent
finds the same items again, asks you each question, and applies your answers: see
[Run a review pass](run-a-review-pass.md).
