import JSZip from 'jszip';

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

export const LOCAL_OPENCODE_SERVER_SCRIPT = `#!/usr/bin/env node
/**
 * Standalone Local OpenCode Bridge Server (Zero npm dependencies)
 * Connects https://vihaans34-web.github.io/Terminal to your local folder, shell, and Ollama.
 * Usage: node opencode-server.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.OPENCODE_PORT || 4096);
const WORKSPACE_ROOT = process.cwd();
const ALLOWED_ORIGINS = new Set([
  'https://vihaans34-web.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
]);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist']);
const BLOCKED_FILES = new Set(['.env', '.env.local', '.env.production']);
const ALLOWED_BINS = new Set([
  'ls', 'pwd', 'cat', 'echo', 'node', 'npm', 'npx', 'git',
  'grep', 'find', 'wc', 'head', 'tail', 'mkdir', 'touch', 'which',
]);

function setCors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function resolveSafe(relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  const cleaned = relPath.replace(/^\\/+/, '');
  const resolved = path.resolve(WORKSPACE_ROOT, cleaned);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) return null;
  const base = path.basename(resolved);
  if (BLOCKED_FILES.has(base) || resolved.includes(path.sep + '.git' + path.sep)) return null;
  return resolved;
}

function listFiles(dir, depth = 0) {
  if (depth > 4) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name) || BLOCKED_FILES.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(WORKSPACE_ROOT, full).replace(/\\\\/g, '/');
    if (entry.isDirectory()) {
      out.push({ path: rel, name: entry.name, type: 'dir', size: 0 });
      out.push(...listFiles(full, depth + 1));
    } else if (entry.isFile()) {
      out.push({ path: rel, name: entry.name, type: 'file', size: fs.statSync(full).size });
    }
    if (out.length >= 300) break;
  }
  return out;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(e); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  setCors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const url = new URL(req.url || '/', 'http://localhost:' + PORT);
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return send(200, { ok: true, mode: 'local-bridge', cwd: WORKSPACE_ROOT });
    }
    if (req.method === 'GET' && url.pathname === '/api/files') {
      return send(200, { files: listFiles(WORKSPACE_ROOT) });
    }
    if (req.method === 'GET' && url.pathname === '/api/file') {
      const target = resolveSafe(url.searchParams.get('path') || '');
      if (!target || !fs.existsSync(target)) return send(404, { error: 'File not found' });
      return send(200, { content: fs.readFileSync(target, 'utf8') });
    }
    if (req.method === 'POST' && url.pathname === '/api/file') {
      const body = await readJson(req);
      const target = resolveSafe(body.path);
      if (!target || typeof body.content !== 'string') return send(400, { error: 'Invalid path or content' });
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, body.content, 'utf8');
      return send(200, { ok: true });
    }
    if (req.method === 'DELETE' && url.pathname === '/api/file') {
      const target = resolveSafe(url.searchParams.get('path') || '');
      if (target && fs.existsSync(target)) fs.unlinkSync(target);
      return send(200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/exec') {
      const body = await readJson(req);
      const cmd = String(body.command || '').trim();
      if (!cmd || /[;&|\`$><\\n\\r]/.test(cmd)) return send(400, { error: 'Invalid command' });
      const [bin, ...args] = cmd.split(/\\s+/);
      if (!ALLOWED_BINS.has(bin)) return send(403, { error: 'Command not allowlisted: ' + bin });
      if (args.some((a) => a.startsWith('/') || a.includes('..'))) return send(400, { error: 'Path must stay in workspace' });
      const child = spawn(bin, args, { cwd: WORKSPACE_ROOT, shell: false });
      let stdout = '', stderr = '';
      child.stdout.on('data', (d) => { stdout += d.toString(); });
      child.stderr.on('data', (d) => { stderr += d.toString(); });
      child.on('close', (code) => send(200, { stdout, stderr, exitCode: code ?? 0 }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/ai/chat') {
      const body = await readJson(req);
      if (body.provider === 'ollama') {
        const r = await fetch('http://127.0.0.1:11434/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: body.model || 'qwen2.5-coder', messages: body.messages, stream: false }),
        });
        const d = await r.json();
        return send(r.ok ? 200 : r.status, { content: d.message?.content || '', error: d.error });
      }
      const r = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: body.model || 'openai', messages: body.messages, stream: false }),
      });
      const d = await r.json();
      return send(r.ok ? 200 : r.status, { content: d.choices?.[0]?.message?.content || '' });
    }
    send(404, { error: 'Not found' });
  } catch (err) {
    send(500, { error: err instanceof Error ? err.message : 'Server error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('OpenCode Local Bridge listening on http://127.0.0.1:' + PORT);
  console.log('Workspace:', WORKSPACE_ROOT);
});
`;

export async function downloadDeployBundle(): Promise<void> {
  const zip = new JSZip();
  zip.file('.github/workflows/deploy.yml', GITHUB_PAGES_WORKFLOW);
  zip.file('opencode-server.mjs', LOCAL_OPENCODE_SERVER_SCRIPT);
  zip.file(
    'README-DEPLOY.md',
    `# Deploying Terminal to https://vihaans34-web.github.io/Terminal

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
3. The included \`.github/workflows/deploy.yml\` workflow builds and publishes the app to:
   **https://vihaans34-web.github.io/Terminal**

## 3. Optional: Connect Your Local Machine to the Live GitHub Pages URL
Run the zero-dependency bridge in any local project directory:
\`\`\`bash
node opencode-server.mjs
\`\`\`
Then click **Connect Local Bridge** inside https://vihaans34-web.github.io/Terminal to edit local files, run commands, and proxy local Ollama models.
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
