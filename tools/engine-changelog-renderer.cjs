// Renders one changelog for the whole engine group. The engine packages share a version and a
// tag, so each package's GitHub release is the same release: the default renderer keeps only the
// changes of one package, and the last package to render would overwrite the others.
const fs = require("node:fs");
const path = require("node:path");
const DefaultChangelogRenderer = require("nx/release/changelog-renderer").default;

const packages = path.join(__dirname, "..", "packages");
const engine = fs.readdirSync(packages).map(dir => require(path.join(packages, dir, "package.json")).name);

module.exports = class EngineChangelogRenderer extends DefaultChangelogRenderer {
  filterChanges(changes) {
    return changes.filter(c => c.affectedProjects === "*" || c.affectedProjects?.some(p => engine.includes(p)));
  }
};
