# Mode: remove

Delete a document that should never have existed: created in error, a duplicate of a document
written the same day, a test artifact. Deletion keeps nothing, so it is rare. A document that was
ever valid retires instead ([statuses.md](../lifecycle/statuses.md) § Retiring a document). If you
are choosing between retiring and deleting, retire.

No tool deletes a document. Every step is by hand, and the deletion waits for the person's answer.

## 1. Ask

Take the removal to the person as one question ([conversation.md](../conversation.md)):

1. Show the document's ID, title, and status.
2. Give the reason: `created-in-error`, `duplicate`, `test-artifact`, or another one you explain.
   A reason outside these is usually a retirement.
3. Run [reference-hygiene.md](../lifecycle/reference-hygiene.md) § Step 1 and show what points at the
   document. Inbound references argue against deleting: something relies on the document, and
   retiring it keeps the ID resolvable.
4. Recommend delete or retire, and wait for the answer.

## 2. Clean the references

Work through [reference-hygiene.md](../lifecycle/reference-hygiene.md) from the scan you already have.
A deletion leaves no successor, so nothing can be repointed: remove the ID from `links`, from any
`succeeded_by`, `resolves`, or `refined_by`, and from the body. A dangling ID in one of those fields
is a `validate` error.

## 3. Delete

1. Delete the file.
2. Run `rebuild_graph`, then `validate`. Done means no errors.

## Returns

| Field | Value |
| --- | --- |
| Document | The ID and the path it occupied |
| Reason | As the person confirmed it |
| References | What was removed from which documents |
| Validation | The `validate` result |
