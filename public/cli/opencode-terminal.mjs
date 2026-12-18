#!/usr/bin/env node
/**
 * Terminal — Keyless OpenCode CLI (Zero npm dependencies, zero API keys required)
 * Installed via: curl -fsSL https://vihaans34-web.github.io/Terminal/install | bash
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = process.cwd();
const VERSION = '1.0.0';

const CLOUD_MODELS = ['openai', 'qwen-coder', 'deepseek', 'mistral'];
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.next', '.cache']);
const BLOCKED_FILES = new Set(['.env', '.env.local', '.env.production', '.env.development']);
const ALLOWED_BINS = new Set([
  'ls', 'pwd', 'cat', 'echo', 'node', 'npm', 'npx', 'git',
  'grep', 'find', 'wc', 'head', 'tail', 'mkdir', 'touch', 'which', 'date', 'whoami',
]);

function resolveSafe(relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  const cleaned = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(WORKSPACE_ROOT, cleaned);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) return null;
  const base = path.basename(resolved);
  if (BLOCKED_FILES.has(base) || resolved.includes(path.sep + '.git' + path.sep)) return null;
  return resolved;
}

function listWorkspaceFiles(dir = WORKSPACE_ROOT, depth = 0) {
  if (depth > 3) return [];
  const results = [];
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name) || BLOCKED_FILES.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(WORKSPACE_ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      results.push(...listWorkspaceFiles(full, depth + 1));
    } else if (entry.isFile()) {
      results.push(rel);
    }
    if (results.length >= 120) break;
  }
  return results;
}

function tokenizeArgs(cmd) {
  const args = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        args.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) args.push(cur);
  return args;
}

function parseActions(text) {
  const actions = [];
  const writeRe = /<opencode_write\s+path=["']([^"']+)["']\s*>([\s\S]*?)<\/opencode_write>/gi;
  let m;
  while ((m = writeRe.exec(text)) !== null) {
    actions.push({
      kind: 'write',
      path: m[1].trim(),
      content: m[2].replace(/^\r?\n/, '').replace(/\r?\n$/, ''),
    });
  }
  const execRe = /<opencode_exec>([\s\S]*?)<\/opencode_exec>/gi;
  while ((m = execRe.exec(text)) !== null) {
    const command = m[1].trim();
    if (command) actions.push({ kind: 'exec', command });
  }
  return actions;
}

function buildSystemPrompt(attachedPaths) {
  const files = listWorkspaceFiles().slice(0, 60);
  const snippets = [];
  for (const rel of attachedPaths) {
    const safe = resolveSafe(rel);
    if (!safe || !fs.existsSync(safe) || !fs.statSync(safe).isFile()) continue;
    const text = fs.readFileSync(safe, 'utf8').slice(0, 12000);
    snippets.push(`### File: ${rel}\n\`\`\`\n${text}\n\`\`\``);
  }
  return [
    'You are Terminal, a concise senior coding agent running in a local shell.',
    'When creating or editing a file, wrap the full file content in:',
    '<opencode_write path="relative/path.ext">',
    '...content...',
    '</opencode_write>',
    'When suggesting a shell command, wrap it in:',
    '<opencode_exec>command here</opencode_exec>',
    files.length ? `\nWorkspace files:\n${files.map((f) => `- ${f}`).join('\n')}` : '',
    snippets.length ? `\nAttached files:\n${snippets.join('\n\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

async function callAI(provider, model, messages, ollamaUrl) {
  if (provider === 'ollama') {
    const url = ollamaUrl.replace(/\/+$/, '') + '/api/chat';
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: false }),
    });
    if (!resp.ok) throw new Error(`Ollama returned HTTP ${resp.status}`);
    const data = await resp.json();
    return data.message?.content || '';
  }

  const resp = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: false }),
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Keyless AI endpoint returned ${resp.status}: ${txt}`);
  }
  const data = await resp.json();
  return data.choices?.[0]?.message?.content || '';
}

function runSafeCommand(command) {
  return new Promise((resolve) => {
    if (!command || /[;&|`$><\n\r]/.test(command)) {
      resolve({ stdout: '', stderr: 'Shell chaining and redirection are disabled.', exitCode: 1 });
      return;
    }
    const [bin, ...args] = tokenizeArgs(command);
    if (!bin || !ALLOWED_BINS.has(bin)) {
      resolve({
        stdout: '',
        stderr: `Command '${bin}' is not allowlisted. Allowed: ${Array.from(ALLOWED_BINS).join(', ')}`,
        exitCode: 1,
      });
      return;
    }
    if (args.some((a) => a.startsWith('/') || a.includes('..'))) {
      resolve({ stdout: '', stderr: 'Arguments must stay within the workspace root.', exitCode: 1 });
      return;
    }
    const child = spawn(bin, args, { cwd: WORKSPACE_ROOT, shell: false });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString('utf8')));
    child.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    child.on('error', (err) => resolve({ stdout, stderr: err.message, exitCode: 1 }));
    child.on('close', (code) => resolve({ stdout, stderr, exitCode: code ?? 0 }));
  });
}

async function listModels(ollamaUrl) {
  console.log('Keyless Cloud Models (Pollinations gateway, no API key):');
  for (const m of CLOUD_MODELS) console.log(`  - ${m}`);
  console.log('');
  console.log(`Checking local Ollama (${ollamaUrl})...`);
  try {
    const resp = await fetch(ollamaUrl.replace(/\/+$/, '') + '/api/tags', {
      signal: AbortSignal.timeout(2000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const list = (data.models || []).map((m) => m.name);
    if (list.length === 0) {
      console.log('  Ollama is running, no models pulled yet. Try: ollama pull qwen2.5-coder');
    } else {
      for (const name of list) console.log(`  - ${name} (ollama)`);
    }
  } catch {
    console.log('  Ollama not detected locally (optional).');
  }
}

function printHelp() {
  console.log(`Terminal v${VERSION} — Keyless OpenCode CLI

Usage:
  terminal-ai                          Start interactive coding REPL
  terminal-ai "your coding prompt"     Run a single prompt and exit
  terminal-ai serve [--port 4096]      Start local OpenCode bridge server
  terminal-ai models                   List keyless cloud & local Ollama models

Options:
  --provider <pollinations|ollama>     AI engine (default: pollinations)
  --model <name>                       Model name (default: qwen-coder)
  --ollama-url <url>                   Ollama URL (default: http://127.0.0.1:11434)
  -v, --version                        Show version
  -h, --help                           Show this help message
`);
}

function startBridgeServer(port) {
  const serverPath = path.join(__dirname, 'opencode-server.mjs');
  if (!fs.existsSync(serverPath)) {
    console.error('Error: opencode-server.mjs not found at ' + serverPath);
    process.exit(1);
  }
  const child = spawn(process.execPath, [serverPath], {
    stdio: 'inherit',
    cwd: WORKSPACE_ROOT,
    env: { ...process.env, OPENCODE_PORT: String(port) },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}

async function applyInteractiveActions(rl, actions) {
  for (const action of actions) {
    if (action.kind === 'write') {
      const target = resolveSafe(action.path);
      if (!target) {
        console.log(`Skipped restricted path: ${action.path}`);
        continue;
      }
      const answer = (await rl.question(`Write ${action.path} (${action.content.length} chars)? [y/N] `))
        .trim()
        .toLowerCase();
      if (answer === 'y' || answer === 'yes') {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, action.content, 'utf8');
        console.log(`Saved ${action.path}`);
      } else {
        console.log(`Skipped ${action.path}`);
      }
    } else if (action.kind === 'exec') {
      const answer = (await rl.question(`Run command "${action.command}"? [y/N] `))
        .trim()
        .toLowerCase();
      if (answer === 'y' || answer === 'yes') {
        const res = await runSafeCommand(action.command);
        if (res.stdout) process.stdout.write(res.stdout);
        if (res.stderr) process.stderr.write(res.stderr);
        console.log(`[exit ${res.exitCode}]`);
      } else {
        console.log(`Skipped command.`);
      }
    }
  }
}

async function main() {
  const rawArgs = process.argv.slice(2);
  let provider = process.env.TERMINAL_AI_PROVIDER || 'pollinations';
  let model = process.env.TERMINAL_AI_MODEL || 'qwen-coder';
  let ollamaUrl = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
  let port = Number(process.env.OPENCODE_PORT || 4096);
  const positional = [];

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    if (arg === '-h' || arg === '--help') {
      printHelp();
      return;
    }
    if (arg === '-v' || arg === '--version') {
      console.log(VERSION);
      return;
    }
    if (arg === '--provider' && rawArgs[i + 1]) {
      provider = rawArgs[++i];
    } else if (arg === '--model' && rawArgs[i + 1]) {
      model = rawArgs[++i];
    } else if (arg === '--ollama-url' && rawArgs[i + 1]) {
      ollamaUrl = rawArgs[++i];
    } else if (arg === '--port' && rawArgs[i + 1]) {
      port = Number(rawArgs[++i]) || 4096;
    } else {
      positional.push(arg);
    }
  }

  if (positional[0] === 'serve') {
    startBridgeServer(port);
    return;
  }

  if (positional[0] === 'models') {
    await listModels(ollamaUrl);
    return;
  }

  if (positional.length > 0 && positional[0] !== 'chat') {
    const prompt = positional.join(' ');
    const messages = [
      { role: 'system', content: buildSystemPrompt([]) },
      { role: 'user', content: prompt },
    ];
    try {
      const reply = await callAI(provider, model, messages, ollamaUrl);
      console.log(reply);
    } catch (err) {
      console.error('Error:', err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
    return;
  }

  const rl = readline.createInterface({ input, output });
  const history = [];
  const attached = new Set();

  console.log(`Terminal v${VERSION} — Keyless OpenCode CLI`);
  console.log(`Provider: ${provider} · Model: ${model} · No API key required`);
  console.log(`Workspace: ${WORKSPACE_ROOT}`);
  console.log('Type /help for commands, or enter any coding prompt.\n');

  try {
    while (true) {
      const line = await rl.question('terminal> ');
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed === '/quit' || trimmed === '/exit') break;
      if (trimmed === '/help') {
        console.log(
          [
            '/help              Show this list',
            '/files             List files in current workspace',
            '/add <path>        Attach a file as prompt context',
            '/drop <path>       Remove an attached file',
            '/model <name>      Change active model',
            '/provider <name>   Switch between pollinations and ollama',
            '/status            Show active provider, model, and attached files',
            '/clear             Clear conversation history',
            '/quit              Exit REPL',
          ].join('\n'),
        );
        continue;
      }
      if (trimmed === '/files') {
        console.log(listWorkspaceFiles().join('\n') || '(no files found)');
        continue;
      }
      if (trimmed.startsWith('/add ')) {
        const rel = trimmed.slice(5).trim();
        const safe = resolveSafe(rel);
        if (!safe || !fs.existsSync(safe) || !fs.statSync(safe).isFile()) {
          console.log(`Cannot attach '${rel}' (not found or restricted).`);
        } else {
          attached.add(rel);
          console.log(`Attached ${rel}`);
        }
        continue;
      }
      if (trimmed.startsWith('/drop ')) {
        const rel = trimmed.slice(6).trim();
        attached.delete(rel);
        console.log(`Dropped ${rel}`);
        continue;
      }
      if (trimmed.startsWith('/model ')) {
        model = trimmed.slice(7).trim() || model;
        console.log(`Model set to ${model}`);
        continue;
      }
      if (trimmed.startsWith('/provider ')) {
        const next = trimmed.slice(10).trim();
        if (next === 'pollinations' || next === 'ollama') {
          provider = next;
          console.log(`Provider set to ${provider}`);
        } else {
          console.log('Valid providers: pollinations, ollama');
        }
        continue;
      }
      if (trimmed === '/status') {
        console.log(`Provider: ${provider} | Model: ${model} | Attached: ${Array.from(attached).join(', ') || 'none'}`);
        continue;
      }
      if (trimmed === '/clear') {
        history.length = 0;
        console.log('Conversation cleared.');
        continue;
      }

      history.push({ role: 'user', content: trimmed });
      const messages = [
        { role: 'system', content: buildSystemPrompt(Array.from(attached)) },
        ...history.slice(-10),
      ];

      process.stdout.write('thinking...\r');
      try {
        const reply = await callAI(provider, model, messages, ollamaUrl);
        process.stdout.write('           \r');
        console.log('\n' + reply + '\n');
        history.push({ role: 'assistant', content: reply });
        const actions = parseActions(reply);
        if (actions.length > 0) {
          await applyInteractiveActions(rl, actions);
        }
      } catch (err) {
        process.stdout.write('           \r');
        console.error('Error:', err instanceof Error ? err.message : String(err));
        history.pop();
      }
    }
  } finally {
    rl.close();
  }
}

main();
