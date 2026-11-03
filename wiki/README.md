# Wiki

LLM-maintained knowledge layer that synthesizes information from `source/` initiative documentation into interlinked topic pages.

## What This Is

The wiki sits between raw source materials (`source/`) and curated deliverables (`output/`). It compiles cross-cutting knowledge from ADRs, RFCs, evidence records, context docs, and plans into persistent, interlinked pages — so insights are built up over time rather than re-derived on every query.

Inspired by the [LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) pattern by Andrej Karpathy.

## Structure

```
wiki/
├── SCHEMA.md           Conventions, page types, quality rules, update protocols
├── index.md            Master catalog of all wiki pages
├── log.md              Chronological record of wiki operations
└── <initiative>/       One folder per initiative (slug from source/initiatives/)
    ├── overview.md     Initiative status dashboard and narrative
    ├── rules/          Hard constraints, gates, and implementation patterns
    ├── guides/         Step-by-step workflows
    └── context/        Background: history, team, rationale
```

## How to Use

- **Browse:** Start with [index.md](index.md) for a catalog of all pages
- **Maintain:** Use the `maintain-wiki` skill (`/kb-kit:maintain-wiki` in chat) — it carries its own mode reference and cadence
- **Conventions:** See [SCHEMA.md](SCHEMA.md) for page types, frontmatter format, citation rules

## Key Rules

1. **Source citations mandatory** — every factual claim cites a source document ID
2. **No archived/superseded sources** — wiki reflects current decisions only
3. **LLM-maintained** — humans read, the LLM writes and maintains
4. **Committed to git** — persistent, versioned, incrementally updated

## Relationship to Other Layers

| Layer     | Role                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------- |
| `source/` | Source of truth — structured decisions (human-authored)                                           |
| `wiki/`   | Synthesized knowledge — compiled from source/ (LLM-maintained)                                    |
| `output/` | Curated deliverables — `documents/` (polished references), `ai/` (agent systems) (human-reviewed) |
