import type { FileEntry, WorkspaceMode } from '../types/terminal';

const SANDBOX_STORAGE_KEY = 'opencode_terminal_sandbox_files_v1';

const DEFAULT_SANDBOX_FILES: Record<string, string> = {
  'README.md': `# Terminal Workspace

An OpenCode-compatible coding workstation running with keyless AI.

## Features
- Zero-API-key AI engines (Pollinations Cloud, In-Browser WebGPU, Local Ollama)
- Multi-mode workspace (Express Server, Local Bridge, Browser Folder, or Sandbox)
- Ready for static deployment at vihaans34-web.github.io/Terminal
`,
  'opencode.json': `{
  "name": "Terminal",
  "provider": "keyless",
  "defaultModel": "qwen-coder",
  "localBridgePort": 4096,
  "githubPagesUrl": "https://vihaans34-web.github.io/Terminal"
}
`,
  'src/main.ts': `export function greet(target: string): string {
  return \`Hello from OpenCode Terminal, \${target}!\`;
}

export function sumRange(start: number, end: number): number {
  let total = 0;
  for (let i = start; i <= end; i++) {
    total += i;
  }
  return total;
}

console.log(greet('developer'));
console.log('Sum 1..10 =', sumRange(1, 10));
`,
  'package.json': `{
  "name": "terminal-workspace",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node src/main.ts"
  }
}
`,
};

function loadSandboxMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback to defaults
  }
  localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(DEFAULT_SANDBOX_FILES));
  return { ...DEFAULT_SANDBOX_FILES };
}

function saveSandboxMap(map: Record<string, string>) {
  localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(map));
}

// Browser File System Access API handles
let activeDirHandle: FileSystemDirectoryHandle | null = null;
const browserFileHandles = new Map<string, FileSystemFileHandle>();

async function walkBrowserDir(
  dirHandle: FileSystemDirectoryHandle,
  prefix = '',
  depth = 0,
): Promise<FileEntry[]> {
  if (depth > 4) return [];
  const entries: FileEntry[] = [];
  const iterable = dirHandle as unknown as {
    entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
  };
  for await (const [name, handle] of iterable.entries()) {
    if (name === 'node_modules' || name === '.git' || name === 'dist') continue;
    const rel = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'directory') {
      entries.push({ path: rel, name, type: 'dir', size: 0 });
      const nested = await walkBrowserDir(handle as FileSystemDirectoryHandle, rel, depth + 1);
      entries.push(...nested);
    } else {
      const fileHandle = handle as FileSystemFileHandle;
      browserFileHandles.set(rel, fileHandle);
      const file = await fileHandle.getFile();
      entries.push({ path: rel, name, type: 'file', size: file.size });
    }
    if (entries.length >= 300) break;
  }
  return entries;
}

export async function pickBrowserDirectory(): Promise<string> {
  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
  };
  if (!win.showDirectoryPicker) {
    throw new Error('Your browser does not support the File System Access API. Use Chrome/Edge or connect the local bridge.');
  }
  const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
  activeDirHandle = handle;
  browserFileHandles.clear();
  return handle.name;
}

export async function checkServerHealth(baseUrl = ''): Promise<{ ok: boolean; cwd?: string }> {
  try {
    const resp = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1800) });
    if (!resp.ok) return { ok: false };
    const data = (await resp.json()) as { ok?: boolean; cwd?: string };
    return { ok: Boolean(data.ok), cwd: data.cwd };
  } catch {
    return { ok: false };
  }
}

export async function listWorkspaceFiles(
  mode: WorkspaceMode,
  bridgeUrl = 'http://localhost:4096',
): Promise<FileEntry[]> {
  if (mode === 'server') {
    const resp = await fetch('/api/files');
    const data = (await resp.json()) as { files: FileEntry[] };
    return data.files || [];
  }
  if (mode === 'local-bridge') {
    const resp = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/api/files`);
    const data = (await resp.json()) as { files: FileEntry[] };
    return data.files || [];
  }
  if (mode === 'browser-fs' && activeDirHandle) {
    browserFileHandles.clear();
    return walkBrowserDir(activeDirHandle);
  }
  const map = loadSandboxMap();
  return Object.entries(map)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([filePath, content]) => ({
      path: filePath,
      name: filePath.split('/').pop() || filePath,
      type: 'file' as const,
      size: new Blob([content]).size,
    }));
}

export async function readWorkspaceFile(
  mode: WorkspaceMode,
  relPath: string,
  bridgeUrl = 'http://localhost:4096',
): Promise<string> {
  if (mode === 'server') {
    const resp = await fetch(`/api/file?path=${encodeURIComponent(relPath)}`);
    const data = (await resp.json()) as { content?: string; error?: string };
    if (!resp.ok) throw new Error(data.error || 'Failed to read file');
    return data.content ?? '';
  }
  if (mode === 'local-bridge') {
    const resp = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/api/file?path=${encodeURIComponent(relPath)}`);
    const data = (await resp.json()) as { content?: string; error?: string };
    if (!resp.ok) throw new Error(data.error || 'Failed to read file');
    return data.content ?? '';
  }
  if (mode === 'browser-fs' && activeDirHandle) {
    const handle = browserFileHandles.get(relPath);
    if (!handle) throw new Error(`File not found: ${relPath}`);
    const file = await handle.getFile();
    return file.text();
  }
  const map = loadSandboxMap();
  if (!(relPath in map)) throw new Error(`File not found: ${relPath}`);
  return map[relPath];
}

export async function writeWorkspaceFile(
  mode: WorkspaceMode,
  relPath: string,
  content: string,
  bridgeUrl = 'http://localhost:4096',
): Promise<void> {
  const cleanPath = relPath.replace(/^\/+/, '');
  if (mode === 'server') {
    const resp = await fetch('/api/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: cleanPath, content }),
    });
    const data = (await resp.json()) as { error?: string };
    if (!resp.ok) throw new Error(data.error || 'Failed to write file');
    return;
  }
  if (mode === 'local-bridge') {
    const resp = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/api/file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: cleanPath, content }),
    });
    const data = (await resp.json()) as { error?: string };
    if (!resp.ok) throw new Error(data.error || 'Failed to write file');
    return;
  }
  if (mode === 'browser-fs' && activeDirHandle) {
    const segments = cleanPath.split('/').filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) throw new Error('Invalid file path');
    let dir = activeDirHandle;
    for (const seg of segments) {
      dir = await dir.getDirectoryHandle(seg, { create: true });
    }
    const fileHandle = await dir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    browserFileHandles.set(cleanPath, fileHandle);
    return;
  }
  const map = loadSandboxMap();
  map[cleanPath] = content;
  saveSandboxMap(map);
}

export async function deleteWorkspaceFile(
  mode: WorkspaceMode,
  relPath: string,
  bridgeUrl = 'http://localhost:4096',
): Promise<void> {
  if (mode === 'server') {
    await fetch(`/api/file?path=${encodeURIComponent(relPath)}`, { method: 'DELETE' });
    return;
  }
  if (mode === 'local-bridge') {
    await fetch(`${bridgeUrl.replace(/\/+$/, '')}/api/file?path=${encodeURIComponent(relPath)}`, {
      method: 'DELETE',
    });
    return;
  }
  if (mode === 'browser-fs' && activeDirHandle) {
    const segments = relPath.split('/').filter(Boolean);
    const fileName = segments.pop();
    if (!fileName) return;
    let dir = activeDirHandle;
    for (const seg of segments) {
      dir = await dir.getDirectoryHandle(seg);
    }
    await dir.removeEntry(fileName);
    browserFileHandles.delete(relPath);
    return;
  }
  const map = loadSandboxMap();
  delete map[relPath];
  saveSandboxMap(map);
}

export async function executeWorkspaceCommand(
  mode: WorkspaceMode,
  command: string,
  bridgeUrl = 'http://localhost:4096',
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  if (mode === 'server') {
    const resp = await fetch('/api/exec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });
    const data = (await resp.json()) as { stdout?: string; stderr?: string; exitCode?: number; error?: string };
    if (!resp.ok && !data.stderr) {
      return { stdout: data.stdout || '', stderr: data.error || 'Execution failed', exitCode: 1 };
    }
    return {
      stdout: data.stdout || '',
      stderr: data.stderr || '',
      exitCode: data.exitCode ?? 0,
    };
  }

  if (mode === 'local-bridge') {
    const resp = await fetch(`${bridgeUrl.replace(/\/+$/, '')}/api/exec`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });
    const data = (await resp.json()) as { stdout?: string; stderr?: string; exitCode?: number; error?: string };
    if (!resp.ok && !data.stderr) {
      return { stdout: data.stdout || '', stderr: data.error || 'Execution failed', exitCode: 1 };
    }
    return {
      stdout: data.stdout || '',
      stderr: data.stderr || '',
      exitCode: data.exitCode ?? 0,
    };
  }

  // Browser Sandbox / Browser-FS virtual shell
  return runVirtualShellCommand(mode, command);
}

async function runVirtualShellCommand(
  mode: WorkspaceMode,
  rawCmd: string,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const trimmed = rawCmd.trim();
  const parts = trimmed.split(/\s+/);
  const bin = parts[0] || '';
  const args = parts.slice(1);
  const files = await listWorkspaceFiles(mode);

  if (bin === 'help') {
    return {
      stdout:
        'Virtual shell commands: ls, pwd, cat <file>, touch <file>, rm <file>, grep <term>, wc <file>, echo <text>, opencode status, clear\nConnect the Local OpenCode Bridge (port 4096) for full native OS shell execution.',
      stderr: '',
      exitCode: 0,
    };
  }
  if (bin === 'pwd') {
    return { stdout: mode === 'browser-fs' ? '/local-folder' : '/virtual-workspace', stderr: '', exitCode: 0 };
  }
  if (bin === 'ls') {
    return {
      stdout: files.map((f) => (f.type === 'dir' ? `${f.path}/` : `${f.path} (${f.size}B)`)).join('\n'),
      stderr: '',
      exitCode: 0,
    };
  }
  if (bin === 'cat') {
    if (!args[0]) return { stdout: '', stderr: 'Usage: cat <file>', exitCode: 1 };
    try {
      const content = await readWorkspaceFile(mode, args[0]);
      return { stdout: content, stderr: '', exitCode: 0 };
    } catch (err) {
      return { stdout: '', stderr: err instanceof Error ? err.message : 'Read error', exitCode: 1 };
    }
  }
  if (bin === 'touch') {
    if (!args[0]) return { stdout: '', stderr: 'Usage: touch <file>', exitCode: 1 };
    await writeWorkspaceFile(mode, args[0], '');
    return { stdout: `Created ${args[0]}`, stderr: '', exitCode: 0 };
  }
  if (bin === 'rm') {
    if (!args[0]) return { stdout: '', stderr: 'Usage: rm <file>', exitCode: 1 };
    await deleteWorkspaceFile(mode, args[0]);
    return { stdout: `Removed ${args[0]}`, stderr: '', exitCode: 0 };
  }
  if (bin === 'echo') {
    return { stdout: args.join(' '), stderr: '', exitCode: 0 };
  }
  if (bin === 'wc') {
    if (!args[0]) return { stdout: '', stderr: 'Usage: wc <file>', exitCode: 1 };
    try {
      const content = await readWorkspaceFile(mode, args[0]);
      const lines = content.split('\n').length;
      const words = content.trim() ? content.trim().split(/\s+/).length : 0;
      return { stdout: `${lines} lines  ${words} words  ${content.length} bytes  ${args[0]}`, stderr: '', exitCode: 0 };
    } catch (err) {
      return { stdout: '', stderr: err instanceof Error ? err.message : 'wc error', exitCode: 1 };
    }
  }
  if (bin === 'grep') {
    if (!args[0]) return { stdout: '', stderr: 'Usage: grep <pattern>', exitCode: 1 };
    const needle = args[0].toLowerCase();
    const hits: string[] = [];
    for (const f of files) {
      if (f.type !== 'file') continue;
      try {
        const text = await readWorkspaceFile(mode, f.path);
        text.split('\n').forEach((line, i) => {
          if (line.toLowerCase().includes(needle)) {
            hits.push(`${f.path}:${i + 1}: ${line.trim()}`);
          }
        });
      } catch {
        // skip
      }
    }
    return { stdout: hits.join('\n') || '(no matches)', stderr: '', exitCode: 0 };
  }
  if (bin === 'opencode') {
    return {
      stdout: `Terminal OpenCode Client\nMode: ${mode}\nFiles indexed: ${files.filter((f) => f.type === 'file').length}\nKeyless AI: Ready`,
      stderr: '',
      exitCode: 0,
    };
  }

  return {
    stdout: '',
    stderr: `Command '${bin}' requires Server Mode or Local Bridge (node opencode-server.mjs). Type 'help' for built-in commands.`,
    exitCode: 127,
  };
}
