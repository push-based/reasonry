#!/usr/bin/env node
// Tracked launcher: pnpm links a bin only if its target exists at install time, and
// dist/ is built by `prepare`, after linking. The server itself is dist/server-reader.js,
// which client registrations name directly.
import "../dist/server-reader.js";
