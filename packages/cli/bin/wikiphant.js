#!/usr/bin/env node
// Tracked launcher: pnpm links a bin only if its target exists at install time, and
// dist/ is built by `prepare`, after linking. The command itself is dist/bin.js.
import "../dist/bin.js";
