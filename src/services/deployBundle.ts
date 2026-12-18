import JSZip from 'jszip';

export const INSTALL_BASE_URL = 'https://vihaans34-web.github.io/Terminal';
export const INSTALL_SCRIPT_URL = `${INSTALL_BASE_URL}/install`;
export const INSTALL_COMMAND = `curl -fsSL ${INSTALL_SCRIPT_URL} | bash`;
export const UNINSTALL_COMMAND = `curl -fsSL ${INSTALL_SCRIPT_URL} | bash -s -- --uninstall`;

export const GITHUB_PAGES_WORKFLOW = `name: Deploy Terminal to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "npm"
      - name: Install dependencies
        run: npm ci
      - name: Build static bundle for vihaans34-web.github.io/Terminal
        run: npm run build
      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist

  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
`;

export async function fetchInstallAsset(relPath: string): Promise<string> {
  const resp = await fetch(`./${relPath.replace(/^\/+/, '')}`);
  if (!resp.ok) {
    throw new Error(`Could not load ./${relPath} (HTTP ${resp.status})`);
  }
  return resp.text();
}

export async function downloadDeployBundle(): Promise<void> {
  const zip = new JSZip();
  zip.file('.github/workflows/deploy.yml', GITHUB_PAGES_WORKFLOW);

  const [installScript, cliScript, serverScript] = await Promise.all([
    fetchInstallAsset('install'),
    fetchInstallAsset('cli/opencode-terminal.mjs'),
    fetchInstallAsset('cli/opencode-server.mjs'),
  ]);

  zip.file('public/install', installScript);
  zip.file('public/cli/opencode-terminal.mjs', cliScript);
  zip.file('public/cli/opencode-server.mjs', serverScript);
  zip.file('opencode-server.mjs', serverScript);

  zip.file(
    'README-DEPLOY.md',
    `# Deploying Terminal to ${INSTALL_BASE_URL}

## 1. Push this repository to GitHub
\`\`\`bash
git init
git add .
git commit -m "Deploy OpenCode Terminal"
git branch -M main
git remote add origin https://github.com/vihaans34-web/Terminal.git
git push -u origin main
\`\`\`

## 2. Enable GitHub Pages
1. Open https://github.com/vihaans34-web/Terminal/settings/pages
2. Under **Build and deployment > Source**, select **GitHub Actions**.
3. The workflow builds \`dist/\`, including \`install\`, \`cli/opencode-terminal.mjs\`, and \`cli/opencode-server.mjs\`, and publishes to:
   **${INSTALL_BASE_URL}**

## 3. One-Line CLI Install
Once Pages is live, anyone can install the keyless CLI and local OpenCode server with:
\`\`\`bash
${INSTALL_COMMAND}
\`\`\`

Then run:
\`\`\`bash
terminal-ai                  # Start interactive keyless AI coding REPL
terminal-ai "fix this bug"   # Run a one-shot prompt
terminal-ai serve            # Start local OpenCode server on port 4096
terminal-ai models           # List keyless cloud & local Ollama models
\`\`\`

To uninstall:
\`\`\`bash
${UNINSTALL_COMMAND}
\`\`\`
`,
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vihaans34-terminal-deploy-kit.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
