#!/usr/bin/env node
/**
 * Standalone Local OpenCode Bridge Server (Zero npm dependencies)
 * Connects https://vihaans34-web.github.io/Terminal to your local folder, shell, and Ollama.
 * Usage: node opencode-server.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.OPENCODE_PORT || process.env.PORT || 4096);
const WORKSPACE_ROOT = process.cwd();
const ALLOWED_ORIGINS = new Set([
  'https://vihaans34-web.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
]);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.next', '.cache']);
const BLOCKED_FILES = new Set(['.env', '.env.local', '.env.production', '.env.development']);
const ALLOWED_BINS = new Set([
  'ls', 'pwd', 'cat', 'echo', 'node', 'npm', 'npx', 'git',
  'grep', 'find', 'wc', 'head', 'tail', 'mkdir', 'touch', 'which', 'date', 'whoami',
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
  const cleaned = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(WORKSPACE_ROOT, cleaned);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) return null;
  const base = path.basename(resolved);
  if (BLOCKED_FILES.has(base) || resolved.includes(path.sep + '.git' + path.sep)) return null;
  return resolved;
}

function tokenizeArgs(input) {
  const args = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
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

function listFiles(dir, depth = 0) {
  if (depth > 4) return [];
  const out = [];
  let items = [];
  try {
    items = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of items) {
    if (IGNORED_DIRS.has(entry.name) || BLOCKED_FILES.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      out.push({ path: rel, name: entry.name, type: 'dir', size: 0 });
      out.push(...listFiles(full, depth + 1));
    } else if (entry.isFile()) {
      try {
        out.push({ path: rel, name: entry.name, type: 'file', size: fs.statSync(full).size });
      } catch {
        // skip unreadable file
      }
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
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  setCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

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
      if (!target || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        return send(404, { error: 'File not found' });
      }
      return send(200, { content: fs.readFileSync(target, 'utf8') });
    }
    if (req.method === 'POST' && url.pathname === '/api/file') {
      const body = await readJson(req);
      const target = resolveSafe(body.path);
      if (!target || typeof body.content !== 'string') {
        return send(400, { error: 'Invalid path or content' });
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, body.content, 'utf8');
      return send(200, { ok: true });
    }
    if (req.method === 'DELETE' && url.pathname === '/api/file') {
      const target = resolveSafe(url.searchParams.get('path') || '');
      if (target && fs.existsSync(target) && fs.statSync(target).isFile()) {
        fs.unlinkSync(target);
      }
      return send(200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/exec') {
      const body = await readJson(req);
      const cmd = String(body.command || '').trim();
      if (!cmd || /[;&|`$><\n\r]/.test(cmd)) {
        return send(400, { error: 'Shell chaining and redirection operators are disabled' });
      }
      const parts = tokenizeArgs(cmd);
      const [bin, ...args] = parts;
      if (!bin || !ALLOWED_BINS.has(bin)) {
        return send(403, { error: 'Command not allowlisted: ' + bin });
      }
      if (args.some((a) => a.startsWith('/') || a.includes('..'))) {
        return send(400, { error: 'Arguments must stay inside the workspace root' });
      }
      const child = spawn(bin, args, { cwd: WORKSPACE_ROOT, shell: false });
      let stdout = '';
      let stderr = '';
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          child.kill('SIGKILL');
          send(408, { stdout, stderr: stderr + '\n[Timed out after 15s]', exitCode: 124 });
        }
      }, 15000);
      child.stdout.on('data', (d) => {
        if (stdout.length < 65536) stdout += d.toString('utf8');
      });
      child.stderr.on('data', (d) => {
        if (stderr.length < 65536) stderr += d.toString('utf8');
      });
      child.on('error', (err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          send(500, { stdout, stderr: err.message, exitCode: 1 });
        }
      });
      child.on('close', (code) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          send(200, { stdout, stderr, exitCode: code ?? 0 });
        }
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/ai/chat') {
      const body = await readJson(req);
      if (body.provider === 'ollama') {
        const r = await fetch('http://127.0.0.1:11434/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: body.model || 'qwen2.5-coder',
            messages: body.messages,
            stream: false,
          }),
        });
        const d = await r.json();
        return send(r.ok ? 200 : r.status, { content: d.message?.content || '', error: d.error });
      }
      const r = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: body.model || 'openai',
          messages: body.messages,
          stream: false,
        }),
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
  console.log('Web UI:    https://vihaans34-web.github.io/Terminal');
});
