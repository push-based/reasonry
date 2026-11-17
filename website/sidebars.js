import { readFileSync } from "node:fs";

// docs/README.md owns the order of the pages. The sidebar follows it: one category for each
// second-level heading, with the pages that the heading's list links to.
const index = readFileSync(new URL("../docs/README.md", import.meta.url), "utf8");

const sidebar = [{ type: "doc", id: "README", label: "Overview" }];
let category;
for (const line of index.split("\n")) {
  const heading = line.match(/^## (.+)$/);
  if (heading) {
    category = { type: "category", label: heading[1], items: [] };
    sidebar.push(category);
    continue;
  }
  const page = line.match(/^- \[[^\]]+\]\(([a-z-]+\/[a-z0-9-]+)\.md\)/);
  if (page && category) category.items.push(page[1]);
}

export default { docs: sidebar.filter(item => item.type !== "category" || item.items.length > 0) };
