import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = resolve(repoRoot, "docs");
const repoUrl = "https://github.com/push-based/kb-kit";

/**
 * The docs link to the skills, ARCHITECTURE.md, and other files outside docs/. Those links work on
 * GitHub as they are. On the site, this plugin points them at the file on GitHub.
 */
function linksOutsideDocsToGitHub() {
  return (tree, file) => {
    const visit = node => {
      if (node.type === "link" && !/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(node.url)) {
        const [path, hash] = node.url.split("#");
        const target = resolve(dirname(file.path), path);
        if (path && relative(docsDir, target).startsWith("..")) {
          node.url = `${repoUrl}/blob/main/${relative(repoRoot, target)}${hash ? `#${hash}` : ""}`;
        }
      }
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };
}

export default {
  title: "kb-kit",
  tagline: "A record of your team's decisions that AI agents can maintain and rely on",
  // The address of the site on GitHub Pages. Change both values if the site moves.
  url: "https://push-based.github.io",
  baseUrl: "/kb-kit/",
  favicon: "img/favicon.png",
  // Geist and Geist Mono, the two families of the PushBased design system.
  stylesheets: [
    "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap",
  ],
  onBrokenLinks: "throw",
  onBrokenAnchors: "throw",
  // "detect" reads .md files as CommonMark, so that text such as <PREFIX> isn't parsed as JSX.
  markdown: { format: "detect", hooks: { onBrokenMarkdownLinks: "throw" } },
  presets: [
    [
      "classic",
      {
        docs: {
          path: "../docs",
          routeBasePath: "/",
          sidebarPath: "./sidebars.js",
          editUrl: ({ docPath }) => `${repoUrl}/edit/main/docs/${docPath}`,
          beforeDefaultRemarkPlugins: [linksOutsideDocsToGitHub],
        },
        blog: false,
        theme: { customCss: "./src/css/custom.css" },
      },
    ],
  ],
  themeConfig: {
    // Follow the reader's light or dark setting.
    colorMode: { respectPrefersColorScheme: true },
    navbar: {
      title: "kb-kit",
      logo: {
        alt: "PushBased",
        src: "img/pushbased-logo.svg",
        srcDark: "img/pushbased-logo-white.svg",
      },
      items: [{ href: repoUrl, label: "GitHub", position: "right" }],
    },
  },
};
