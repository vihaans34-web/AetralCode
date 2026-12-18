export type WorkspaceMode = 'server' | 'local-bridge' | 'browser-fs' | 'sandbox';

export type AIEngineId = 'pollinations' | 'webgpu' | 'ollama';

export interface ModelOption {
  id: string;
  engine: AIEngineId;
  label: string;
  description: string;
  contextLabel: string;
}

export interface FileEntry {
  path: string;
  name: string;
  type: 'file' | 'dir';
  size: number;
}

export interface ProposedWriteAction {
  id: string;
  kind: 'write';
  path: string;
  content: string;
  applied?: boolean;
}

export interface ProposedExecAction {
  id: string;
  kind: 'exec';
  command: string;
  output?: string;
  exitCode?: number;
}

export type ProposedAction = ProposedWriteAction | ProposedExecAction;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  model?: string;
  engine?: AIEngineId;
  durationMs?: number;
  actions?: ProposedAction[];
  attachedFiles?: string[];
  error?: string;
}

export interface CodingSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ShellEntry {
  id: string;
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  timestamp: number;
  mode: WorkspaceMode;
}

export interface WebGPUProgress {
  status: 'idle' | 'loading' | 'ready' | 'error';
  modelId: string | null;
  device: 'webgpu' | 'wasm' | null;
  progress: number;
  file?: string;
  error?: string;
}
