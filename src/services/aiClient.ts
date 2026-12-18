import type {
  AIEngineId,
  FileEntry,
  ModelOption,
  ProposedAction,
  WebGPUProgress,
  WorkspaceMode,
} from '../types/terminal';

export const KEYLESS_MODELS: ModelOption[] = [
  {
    id: 'openai',
    engine: 'pollinations',
    label: 'OpenAI Keyless',
    description: 'Zero-key cloud reasoning & code generation via Pollinations OpenAI-compatible gateway.',
    contextLabel: 'Cloud · Instant',
  },
  {
    id: 'qwen-coder',
    engine: 'pollinations',
    label: 'Qwen 2.5 Coder 32B',
    description: 'Dedicated code synthesis and refactoring model hosted without requiring an API key.',
    contextLabel: 'Cloud · Code',
  },
  {
    id: 'deepseek',
    engine: 'pollinations',
    label: 'DeepSeek Keyless',
    description: 'Strong multi-step debugging and architectural planning via keyless gateway.',
    contextLabel: 'Cloud · Reasoning',
  },
  {
    id: 'mistral',
    engine: 'pollinations',
    label: 'Mistral Keyless',
    description: 'Fast general-purpose instruction model with zero authentication required.',
    contextLabel: 'Cloud · Fast',
  },
  {
    id: 'onnx-community/Qwen2.5-Coder-0.5B-Instruct',
    engine: 'webgpu',
    label: 'Qwen2.5-Coder 0.5B (In-Browser)',
    description: 'Runs 100% inside your browser via WebGPU/WASM (~380MB cached locally). Zero network after load.',
    contextLabel: 'Local · WebGPU',
  },
  {
    id: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    engine: 'webgpu',
    label: 'SmolLM2 360M (In-Browser)',
    description: 'Lightweight local browser model (~240MB cached). Ideal for quick offline edits.',
    contextLabel: 'Local · WebGPU',
  },
  {
    id: 'qwen2.5-coder:latest',
    engine: 'ollama',
    label: 'Ollama Local (qwen2.5-coder)',
    description: 'Connects directly to your local Ollama daemon on localhost:11434 with zero API keys.',
    contextLabel: 'Local · Ollama',
  },
];

let workerInstance: Worker | null = null;
const progressListeners = new Set<(state: WebGPUProgress) => void>();
let currentWebGPUState: WebGPUProgress = {
  status: 'idle',
  modelId: null,
  device: null,
  progress: 0,
};

function notifyProgress(next: WebGPUProgress) {
  currentWebGPUState = next;
  progressListeners.forEach((cb) => cb(next));
}

export function subscribeWebGPUProgress(cb: (state: WebGPUProgress) => void): () => void {
  progressListeners.add(cb);
  cb(currentWebGPUState);
  return () => progressListeners.delete(cb);
}

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/webllm.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.addEventListener('message', (ev: MessageEvent) => {
      const msg = ev.data as {
        type: string;
        modelId?: string;
        device?: 'webgpu' | 'wasm';
        progress?: number;
        file?: string;
        error?: string;
      };
      if (msg.type === 'progress') {
        notifyProgress({
          status: 'loading',
          modelId: msg.modelId ?? currentWebGPUState.modelId,
          device: msg.device ?? currentWebGPUState.device,
          progress: msg.progress ?? 0,
          file: msg.file,
        });
      } else if (msg.type === 'ready') {
        notifyProgress({
          status: 'ready',
          modelId: msg.modelId ?? null,
          device: msg.device ?? 'wasm',
          progress: 100,
        });
      } else if (msg.type === 'error') {
        notifyProgress({
          status: 'error',
          modelId: currentWebGPUState.modelId,
          device: currentWebGPUState.device,
          progress: 0,
          error: msg.error || 'Failed to initialize browser model',
        });
      } else if (msg.type === 'unloaded') {
        notifyProgress({
          status: 'idle',
          modelId: null,
          device: null,
          progress: 0,
        });
      }
    });
  }
  return workerInstance;
}

export function preloadBrowserModel(modelId: string) {
  const worker = getWorker();
  notifyProgress({
    status: 'loading',
    modelId,
    device: null,
    progress: 2,
    file: 'Starting Web Worker...',
  });
  worker.postMessage({ type: 'load', modelId });
}

export function unloadBrowserModel() {
  if (workerInstance) {
    workerInstance.postMessage({ type: 'unload' });
  }
}

export async function fetchOllamaModels(ollamaBaseUrl = 'http://localhost:11434'): Promise<string[]> {
  const cleanUrl = ollamaBaseUrl.replace(/\/+$/, '');
  const resp = await fetch(`${cleanUrl}/api/tags`);
  if (!resp.ok) {
    throw new Error(`Ollama returned HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { models?: Array<{ name: string }> };
  return (data.models || []).map((m) => m.name);
}

export function buildOpenCodeSystemPrompt(
  files: FileEntry[],
  attachedContents: Array<{ path: string; content: string }>,
  workspaceMode: WorkspaceMode,
): string {
  const fileList = files
    .filter((f) => f.type === 'file')
    .slice(0, 80)
    .map((f) => `- ${f.path}`)
    .join('\n');

  const contextSnippets = attachedContents
    .map((f) => `### File: ${f.path}\n\`\`\`\n${f.content.slice(0, 12000)}\n\`\`\``)
    .join('\n\n');

  return [
    'You are OpenCode Terminal, a pragmatic senior software engineering agent running in a web terminal.',
    `Active workspace mode: ${workspaceMode}.`,
    'When you want to create or modify a file, wrap the full file content in:',
    '<opencode_write path="relative/path/to/file.ext">',
    '...complete file contents...',
    '</opencode_write>',
    'When you want to propose a terminal command for the user to run, wrap it in:',
    '<opencode_exec>command here</opencode_exec>',
    'Keep explanations concise, direct, and technical.',
    fileList ? `\nWorkspace files:\n${fileList}` : '',
    contextSnippets ? `\nAttached file contents:\n${contextSnippets}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseProposedActions(text: string): ProposedAction[] {
  const actions: ProposedAction[] = [];
  let idx = 0;

  const writeRegex = /<opencode_write\s+path=["']([^"']+)["']\s*>([\s\S]*?)<\/opencode_write>/gi;
  let match: RegExpExecArray | null;
  while ((match = writeRegex.exec(text)) !== null) {
    const filePath = match[1].trim();
    const content = match[2].replace(/^\r?\n/, '').replace(/\r?\n$/, '');
    if (filePath) {
      actions.push({
        id: `write-${idx++}-${Date.now()}`,
        kind: 'write',
        path: filePath,
        content,
      });
    }
  }

  const execRegex = /<opencode_exec>([\s\S]*?)<\/opencode_exec>/gi;
  while ((match = execRegex.exec(text)) !== null) {
    const command = match[1].trim();
    if (command) {
      actions.push({
        id: `exec-${idx++}-${Date.now()}`,
        kind: 'exec',
        command,
      });
    }
  }

  return actions;
}

export interface GenerateChatParams {
  engine: AIEngineId;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  hasServerApi: boolean;
  localBridgeUrl?: string;
  ollamaUrl?: string;
  onStreamToken?: (partialText: string) => void;
}

export async function generateKeylessChat({
  engine,
  model,
  messages,
  hasServerApi,
  localBridgeUrl,
  ollamaUrl = 'http://localhost:11434',
  onStreamToken,
}: GenerateChatParams): Promise<string> {
  if (engine === 'webgpu') {
    const worker = getWorker();
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<string>((resolve, reject) => {
      const handleMessage = (ev: MessageEvent) => {
        const msg = ev.data as { type: string; requestId?: string; text?: string; error?: string };
        if (msg.requestId !== requestId) return;
        if (msg.type === 'token' && typeof msg.text === 'string') {
          onStreamToken?.(msg.text);
        } else if (msg.type === 'done') {
          worker.removeEventListener('message', handleMessage);
          resolve(msg.text || '');
        } else if (msg.type === 'generate_error') {
          worker.removeEventListener('message', handleMessage);
          reject(new Error(msg.error || 'In-browser model failed'));
        }
      };
      worker.addEventListener('message', handleMessage);
      worker.postMessage({ type: 'generate', requestId, modelId: model, messages });
    });
  }

  if (engine === 'ollama') {
    const cleanOllama = ollamaUrl.replace(/\/+$/, '');
    // Try direct browser Ollama first (works when OLLAMA_ORIGINS=* or same host), then local bridge or server proxy
    try {
      const resp = await fetch(`${cleanOllama}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, stream: false }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { message?: { content?: string } };
        return data.message?.content || '';
      }
    } catch {
      // Fallback to bridge or server proxy
    }

    if (localBridgeUrl) {
      const resp = await fetch(`${localBridgeUrl.replace(/\/+$/, '')}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'ollama', model, messages }),
      });
      const data = (await resp.json()) as { content?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || 'Local bridge Ollama request failed');
      return data.content || '';
    }

    if (hasServerApi) {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'ollama', model, messages }),
      });
      const data = (await resp.json()) as { content?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || 'Server Ollama proxy failed');
      return data.content || '';
    }

    throw new Error(
      `Could not reach Ollama at ${cleanOllama}. Start Ollama with OLLAMA_ORIGINS="*" ollama serve, or run the local bridge server.`,
    );
  }

  // Default: Pollinations keyless cloud AI
  if (hasServerApi) {
    const resp = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'pollinations', model, messages }),
    });
    const data = (await resp.json()) as { content?: string; error?: string };
    if (!resp.ok) throw new Error(data.error || 'Keyless AI server request failed');
    return data.content || '';
  }

  if (localBridgeUrl) {
    const resp = await fetch(`${localBridgeUrl.replace(/\/+$/, '')}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'pollinations', model, messages }),
    });
    const data = (await resp.json()) as { content?: string; error?: string };
    if (!resp.ok) throw new Error(data.error || 'Local bridge AI request failed');
    return data.content || '';
  }

  // Direct browser call (ideal for static GitHub Pages at vihaans34-web.github.io/Terminal)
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
    throw new Error(`Keyless AI endpoint returned ${upstream.status}: ${errText}`);
  }

  const data = (await upstream.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content || '';
}
