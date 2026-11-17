// Versions the Wikiphant plugin for `nx release`: Claude Code reads the version from
// .claude-plugin/plugin.json, and npm reads it from package.json, so a release writes both.
const path = require("node:path");
const js = require("@nx/js/src/release/version-actions");

module.exports = class PluginVersionActions extends js.default {
  async updateProjectVersion(tree, newVersion) {
    const logs = await super.updateProjectVersion(tree, newVersion);
    const manifest = path.join(this.projectGraphNode.data.root, ".claude-plugin", "plugin.json");
    this.updateManifestValues(tree, manifest, [{ path: ["version"], value: newVersion }]);
    return [...logs, `✍️  New version ${newVersion} written to manifest: ${manifest}`];
  }
};
// Keeps the lock file update that the default actions run after versioning.
module.exports.afterAllProjectsVersioned = js.afterAllProjectsVersioned;
