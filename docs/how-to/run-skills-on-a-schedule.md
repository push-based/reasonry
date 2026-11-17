# Run skills on a schedule with Claude Code

Some work on a knowledge base repeats, such as the weekly review pass. You can start that work
from a scheduler with a headless run of Claude Code: a run that reads its prompt from a file,
works without a person in the conversation, and prints its answer. This page gives the commands
for Claude Code. For another tool, see [Use another tool](#use-another-tool).

Every Wikiphant skill asks you before it changes a status or writes a document, and a headless run
has nobody to answer. Split the work in two:

- The scheduled run finds and reports. Its prompt tells the agent to stop at the first question
  and to report every finding with its sources.
- You read the report, start an interactive session, and run the same skill to decide and apply.

**Caution:** Don't ask a headless run to accept decisions or to apply a plan. The challenge gate
depends on a person's answers, and a headless run has nobody to give them. A run that reaches the
gate reports its findings and leaves the decision as a draft.

## Before you begin

Make sure that the machine that runs the schedule has the following:

- Claude Code, and Node.js 22.18 or later.
- The Wikiphant plugin, installed in the knowledge base: see
  [Install Wikiphant](install-wikiphant.md). A headless run loads an installed plugin, and it
  doesn't prompt to install one.

## Write the prompt

Save the prompt as a file in the knowledge base, such as `scripts/weekly-pass-prompt.md`. State
the limits first, and then the task. The following prompt runs the first step of the review pass
for one initiative:

```text
This is an unattended run in a knowledge base. Nobody can answer questions. Follow the procedure
up to the point where it asks the person a question, then report every finding with the document
IDs and the quotes that support it, and stop. Don't write, change, or delete any file.

Run /wikiphant:sweep-corpus with only step 1, open decisions, for the initiative team-tooling. The
previous pass was on 2026-01-12.
```

Name the steps and the initiatives that the run covers, because a full pass over a large knowledge
base takes longer and costs more than a narrow one. For the 7 steps, see
[Run a review pass](run-a-review-pass.md).

The review pass uses the date of the previous pass to find what changed. Put the date in the
prompt, or let the script that starts the run fill it in.

## Start the run

In the knowledge base's folder, start the run with the prompt file as input. The following
commands save the report as raw material, in a file that carries the date of the run:

```bash
report=$(mktemp)
claude -p --add-dir ~/.claude/plugins/cache/wikiphant --allowedTools mcp__plugin_wikiphant_wikiphant-keeper --max-budget-usd 5 < PROMPT_FILE > "$report" && mv "$report" "source/raw/$(date +%F)-review-pass.md"
```

Replace `PROMPT_FILE` with the prompt's path. The report goes to a temporary file first, so that
the run doesn't read its own unfinished report, and so that a run that fails leaves no file in the
knowledge base.

The options do the following:

- `-p` makes the run headless.
- `--add-dir` lets the run read the skills' own files. Claude Code keeps an installed plugin in the
  `~/.claude/plugins/cache/` folder, which is outside the knowledge base. Without the option, the
  run can't read those files, and it works without the instructions for its read-only agents. If
  you added the marketplace from a folder on your machine, Claude Code loads the plugin from that
  folder: pass that folder.
- `--allowedTools` approves the tools of the plugin's `wikiphant-keeper` server, so that the run
  doesn't stop at a permission prompt.
- `--max-budget-usd` caps what the run can spend, in US dollars.

## Schedule the run

Use the scheduler that you have: cron, a scheduled workflow in continuous integration, or the
scheduled tasks of your AI coding tool. For example, the following crontab entry starts a script
every Monday at 9 AM. Replace `KB_DIR` with the knowledge base's path:

```text
0 9 * * 1 cd KB_DIR && ./scripts/weekly-pass.sh
```

The script needs three things:

- The two commands from the preceding section.
- The full paths of `claude` and `node`, or a `PATH` setting, because a scheduler starts with a
  small environment.
- A rebuild of the graph before the `claude` command. The prompt forbids the run to write files,
  and a rebuild writes the `graph.json` file, so a run that follows the prompt works with the
  graph that it finds:

  ```bash
  npx -y @push-based/wikiphant@1 graph build
  ```

## Check what the run did

The approved tools include the ones that change documents, and the prompt is the only thing that
keeps the run from calling them. After each run, confirm that the run changed no file. The
following command lists what changed in the working tree:

```bash
git status --short
```

The output has one line for the report, such as `?? source/raw/2026-01-19-review-pass.md`. If git
tracks `graph.json`, the rebuild in the script leaves a second line, ` M graph.json`. Any other
line names a file that the run changed in spite of the prompt.

For more safety, run the scheduled job in a copy of the knowledge base, such as a separate clone
or a git worktree, and not in the folder where people work.

## Act on the report

The report lists each finding with the documents that support it. The following excerpt comes from
the report of a headless run of step 1 on Wikiphant's test knowledge base, which belongs to a
fictional tram operator. The excerpt is shortened:

```markdown
## Sweep pass — step 1 (open decisions) — test-initiative

### Inventory taken

- Open questions: Q-VT-0001, Q-VT-0002, Q-VT-0003, Q-VT-0004
- Draft decisions: DEC-VT-0006, DEC-VT-0007

**1. Q-VT-0001 → `resolve`**
- Resolved by: **DEC-VT-0003** (accepted, 2026-05-04).

**Q-VT-0002 — `keep`**
- Reason: No accepted decision proposes a staffing model. DEC-VT-0007 depends on this question but is itself still draft, so it can't settle it.
```

After you read the report, run the skill in an interactive session with the same scope. The agent
finds the same items again, asks you each question, and applies your answers: see
[Run a review pass](run-a-review-pass.md). Commit the report with the changes that it led to, so
that the knowledge base keeps what each pass found.

## Use another tool

The same split works in any AI coding tool that has a headless mode. The parts are the same:

- Install the skills and the `wikiphant-keeper` server for the tool: see
  [Use Wikiphant in another harness](use-wikiphant-in-another-harness.md).
- Use the same prompt. It names the limits and the skill, and neither depends on the tool.
- In the tool's own configuration, approve the tools of the `wikiphant-keeper` server, so that the
  run doesn't stop at a permission prompt.
- Start the tool's headless mode in the knowledge base's folder, and save its output in the
  `source/raw/` folder.

For the headless mode and the permission settings, see the tool's own documentation.
