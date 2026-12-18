import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname);
const PORT = Number(process.env.PORT || 3000);

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.next', '.cache']);
const BLOCKED_FILES = new Set(['.env', '.env.local', '.env.production', '.env.development']);

const ALLOWED_COMMANDS = new Set([
  'ls',
  'pwd',
  'cat',
  'echo',
  'node',
  'npm',
  'npx',
  'git',
  'grep',
  'find',
  'wc',
  'head',
  'tail',
  'mkdir',
  'touch',
  'tsc',
  'which',
  'date',
  'whoami',
]);

function resolveWorkspacePath(relPath: string): string | null {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  const cleaned = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(WORKSPACE_ROOT, cleaned);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    return null;
  }
  const baseName = path.basename(resolved);
  if (BLOCKED_FILES.has(baseName) || resolved.includes(`${path.sep}.git${path.sep}`)) {
    return null;
  }
  return resolved;
}

interface FileEntry {
  path: string;
  name: string;
  type: 'file' | 'dir';
  size: number;
}

function listWorkspaceFiles(dir: string, depth = 0): FileEntry[] {
  if (depth > 5) return [];
  const entries: FileEntry[] = [];
  let items: fs.Dirent[];
  try {
    items = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const item of items) {
    if (IGNORED_DIRS.has(item.name) || BLOCKED_FILES.has(item.name)) continue;
    const full = path.join(dir, item.name);
    const rel = path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/');
    if (item.isDirectory()) {
      entries.push({ path: rel, name: item.name, type: 'dir', size: 0 });
      entries.push(...listWorkspaceFiles(full, depth + 1));
    } else if (item.isFile()) {
      try {
        const stat = fs.statSync(full);
        entries.push({ path: rel, name: item.name, type: 'file', size: stat.size });
      } catch {
        // skip unreadable files
      }
    }
    if (entries.length >= 400) break;
  }
  return entries;
}

function tokenizeArgs(input: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        args.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) args.push(current);
  return args;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const publicDir = path.join(WORKSPACE_ROOT, 'public');

  app.get('/install', (_req: Request, res: Response) => {
    const installPath = path.join(publicDir, 'install');
    if (!fs.existsSync(installPath)) {
      res.status(404).type('text/plain').send('Installer script not found.\n');
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(installPath);
  });

  app.get('/cli/:filename', (req: Request, res: Response) => {
    const filename = path.basename(String(req.params.filename || ''));
    if (filename !== 'opencode-terminal.mjs' && filename !== 'opencode-server.mjs') {
      res.status(404).type('text/plain').send('CLI asset not found.\n');
      return;
    }
    const target = path.join(publicDir, 'cli', filename);
    if (!fs.existsSync(target)) {
      res.status(404).type('text/plain').send('CLI asset not found.\n');
      return;
    }
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(target);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mode: 'opencode-server',
      name: 'Terminal',
      cwd: WORKSPACE_ROOT,
      nodeVersion: process.version,
    });
  });

  app.get('/api/files', (_req: Request, res: Response) => {
    const files = listWorkspaceFiles(WORKSPACE_ROOT);
    res.json({ files });
  });

  app.get('/api/file', (req: Request, res: Response) => {
    const relPath = String(req.query.path || '');
    const resolved = resolveWorkspacePath(relPath);
    if (!resolved) {
      res.status(400).json({ error: 'Invalid or restricted file path' });
      return;
    }
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        res.status(400).json({ error: 'Target is not a file' });
        return;
      }
      if (stat.size > 512 * 1024) {
        res.status(413).json({ error: 'File exceeds 512KB editor limit' });
        return;
      }
      const content = fs.readFileSync(resolved, 'utf8');
      res.json({ path: relPath, content });
    } catch {
      res.status(404).json({ error: 'File not found' });
    }
  });

  app.post('/api/file', (req: Request, res: Response) => {
    const { path: relPath, content } = req.body as { path?: string; content?: string };
    if (typeof relPath !== 'string' || typeof content !== 'string') {
      res.status(400).json({ error: 'Both path and content strings are required' });
      return;
    }
    const resolved = resolveWorkspacePath(relPath);
    if (!resolved) {
      res.status(400).json({ error: 'Invalid or restricted file path' });
      return;
    }
    try {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, content, 'utf8');
      res.json({ ok: true, path: relPath });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Write failed' });
    }
  });

  app.delete('/api/file', (req: Request, res: Response) => {
    const relPath = String(req.query.path || '');
    const resolved = resolveWorkspacePath(relPath);
    if (!resolved) {
      res.status(400).json({ error: 'Invalid or restricted file path' });
      return;
    }
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        fs.unlinkSync(resolved);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  app.post('/api/exec', (req: Request, res: Response) => {
    const { command } = req.body as { command?: string };
    if (typeof command !== 'string' || !command.trim()) {
      res.status(400).json({ error: 'Command string is required' });
      return;
    }
    if (/[;&|`$><\n\r]/.test(command)) {
      res.status(400).json({ error: 'Shell chaining and redirection operators are disabled for safety' });
      return;
    }

    const parts = tokenizeArgs(command.trim());
    if (parts.length === 0) {
      res.status(400).json({ error: 'Empty command' });
      return;
    }
    const [bin, ...args] = parts;
    if (!ALLOWED_COMMANDS.has(bin)) {
      res.status(403).json({
        error: `Command '${bin}' is not in the server allowlist. Allowed: ${Array.from(ALLOWED_COMMANDS).join(', ')}`,
      });
      return;
    }

    for (const arg of args) {
      if (arg.startsWith('/') || arg.includes('..')) {
        res.status(400).json({ error: 'Arguments cannot escape the workspace root' });
        return;
      }
    }

    const child = spawn(bin, args, {
      cwd: WORKSPACE_ROOT,
      shell: false,
      env: { ...process.env, NO_COLOR: '1' },
    });

    let stdout = '';
    let stderr = '';
    const MAX_OUT = 64 * 1024;
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill('SIGKILL');
        res.status(408).json({ stdout, stderr: stderr + '\n[Timed out after 15s]', exitCode: 124 });
      }
    }, 15000);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUT) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUT) stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        res.status(500).json({ stdout, stderr: err.message, exitCode: 1 });
      }
    });

    child.on('close', (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        res.json({ stdout, stderr, exitCode: code ?? 0 });
      }
    });
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const { provider, model, messages } = req.body as {
      provider?: string;
      model?: string;
      messages?: Array<{ role: string; content: string }>;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'messages array is required' });
      return;
    }

    try {
      if (provider === 'ollama') {
        const ollamaResp = await fetch('http://127.0.0.1:11434/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: model || 'qwen2.5-coder',
            messages,
            stream: false,
          }),
        });
        if (!ollamaResp.ok) {
          const text = await ollamaResp.text();
          res.status(ollamaResp.status).json({ error: `Ollama error: ${text}` });
          return;
        }
        const data = (await ollamaResp.json()) as { message?: { content?: string } };
        res.json({ content: data.message?.content || '' });
        return;
      }

      // Default keyless provider: Pollinations OpenAI-compatible API (zero API key required)
      const upstream = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model || 'openai',
          messages,
          stream: false,
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text();
        res.status(upstream.status).json({ error: `Upstream keyless AI error: ${errText}` });
        return;
      }

      const data = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content || '';
      res.json({ content });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to reach keyless AI endpoint',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Terminal OpenCode server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
