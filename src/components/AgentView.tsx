import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Copy,
  FileEdit,
  Play,
  SlidersHorizontal,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import type {
  AIEngineId,
  ChatMessage,
  ModelOption,
  ProposedAction,
  WebGPUProgress,
} from '../types/terminal';

interface AgentViewProps {
  messages: ChatMessage[];
  isGenerating: boolean;
  streamingText: string;
  selectedModel: ModelOption;
  attachedFiles: string[];
  autoApplyEdits: boolean;
  webgpuProgress: WebGPUProgress;
  onToggleAutoApply: () => void;
  onRemoveAttachedFile: (path: string) => void;
  onSendMessage: (prompt: string) => void;
  onRunSlashCommand: (cmd: string) => void;
  onApplyWriteAction: (messageId: string, actionId: string, path: string, content: string) => void;
  onRunExecAction: (messageId: string, actionId: string, command: string) => void;
  onOpenModels: () => void;
}

const SLASH_COMMANDS = [
  { cmd: '/help', desc: 'Show available terminal commands and shortcuts' },
  { cmd: '/init', desc: 'Scan workspace files and generate architecture summary' },
  { cmd: '/models', desc: 'Switch keyless AI engine (Cloud, WebGPU, Ollama)' },
  { cmd: '/clear', desc: 'Clear messages in the active session' },
  { cmd: '/new', desc: 'Start a fresh coding session' },
  { cmd: '/export', desc: 'Download current session transcript as Markdown' },
  { cmd: '/install', desc: 'Open vihaans34-web.github.io/Terminal deployment guide' },
];

const STARTER_PROMPTS = [
  'Analyze the workspace files and suggest improvements.',
  'Create a TypeScript helper module with unit tests.',
  'Write a clean Express REST endpoint with input validation.',
  'Explain how to deploy this server to vihaans34-web.github.io/Terminal.',
];

export const AgentView: React.FC<AgentViewProps> = ({
  messages,
  isGenerating,
  streamingText,
  selectedModel,
  attachedFiles,
  autoApplyEdits,
  webgpuProgress,
  onToggleAutoApply,
  onRemoveAttachedFile,
  onSendMessage,
  onRunSlashCommand,
  onApplyWriteAction,
  onRunExecAction,
  onOpenModels,
}) => {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const showSlashMenu = input.startsWith('/') && !input.includes(' ');
  const filteredCommands = SLASH_COMMANDS.filter((c) =>
    c.cmd.startsWith(input.trim().toLowerCase()),
  );

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isGenerating) return;
    if (trimmed.startsWith('/')) {
      setInput('');
      onRunSlashCommand(trimmed);
      return;
    }
    setInput('');
    onSendMessage(trimmed);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const renderActionCard = (messageId: string, action: ProposedAction) => {
    if (action.kind === 'write') {
      return (
        <div
          key={action.id}
          className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-[#0B0F14]"
        >
          <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <FileEdit className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-mono">{action.path}</span>
            </div>
            <button
              type="button"
              onClick={() => onApplyWriteAction(messageId, action.id, action.path, action.content)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                action.applied
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              {action.applied ? <Check className="h-3.5 w-3.5" /> : null}
              <span>{action.applied ? 'Applied' : 'Apply Edit'}</span>
            </button>
          </div>
          <pre className="max-h-56 overflow-auto p-3 font-mono text-xs leading-relaxed text-slate-300">
            <code>{action.content}</code>
          </pre>
        </div>
      );
    }

    return (
      <div
        key={action.id}
        className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-[#0B0F14]"
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <TerminalIcon className="h-3.5 w-3.5 text-amber-400" />
            <code className="font-mono">{action.command}</code>
          </div>
          <button
            type="button"
            onClick={() => onRunExecAction(messageId, action.id, action.command)}
            className="flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <Play className="h-3 w-3 text-emerald-400" />
            <span>Run</span>
          </button>
        </div>
        {typeof action.output === 'string' && (
          <pre className="max-h-40 overflow-auto p-3 font-mono text-xs text-slate-300">
            {action.output || '(no output)'}
          </pre>
        )}
      </div>
    );
  };

  const formatEngineLabel = (engine?: AIEngineId) => {
    if (engine === 'webgpu') return 'In-Browser WebGPU';
    if (engine === 'ollama') return 'Local Ollama';
    return 'Keyless Cloud';
  };

  return (
    <div className="flex h-full flex-col bg-[#0B0F14]">
      {/* Sub-toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 bg-[#111720]/70 px-5 py-2.5">
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <button
            type="button"
            onClick={onOpenModels}
            className="flex items-center gap-2 rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-700 transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
            <span>{selectedModel.label}</span>
          </button>
          <span aria-hidden="true">·</span>
          <span>No API key required</span>
          {selectedModel.engine === 'webgpu' && webgpuProgress.status === 'loading' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-amber-400">
                Loading model {webgpuProgress.progress}%
              </span>
            </>
          )}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-400 select-none">
          <input
            type="checkbox"
            checked={autoApplyEdits}
            onChange={onToggleAutoApply}
            className="h-3.5 w-3.5 rounded border-slate-700 bg-[#0B0F14] accent-emerald-500"
          />
          <span>Auto-apply file edits</span>
        </label>
      </div>

      {/* Transcript */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
        <div className="mx-auto max-w-4xl space-y-6">
          {messages.length === 0 ? (
            <div className="py-10">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
                Keyless AI Coding Terminal
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
                Ask for code edits, architecture reviews, or shell commands. Attach files from the
                sidebar, type <code className="font-mono text-slate-200">/</code> for terminal
                commands, or switch between Keyless Cloud, In-Browser WebGPU, and Local Ollama.
              </p>

              <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSendMessage(prompt)}
                    className="rounded-lg border border-slate-800 bg-[#111720] p-3.5 text-left text-xs leading-relaxed text-slate-300 hover:border-slate-700 hover:bg-[#161E29] transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`rounded-lg border px-4 py-3.5 ${
                    isUser
                      ? 'border-slate-800/80 bg-[#111720]'
                      : 'border-slate-800/60 bg-[#161E29]/60'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-4 text-xs text-slate-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-200">
                        {isUser ? 'You' : msg.role === 'system' ? 'Terminal' : 'OpenCode Agent'}
                      </span>
                      {msg.model && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{msg.model}</span>
                        </>
                      )}
                      {msg.engine && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatEngineLabel(msg.engine)}</span>
                        </>
                      )}
                      {typeof msg.durationMs === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {(msg.durationMs / 1000).toFixed(2)}s
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{timeStr}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
                      aria-label="Copy message"
                    >
                      {copiedId === msg.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {msg.attachedFiles && msg.attachedFiles.length > 0 && (
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>Context:</span>
                      {msg.attachedFiles.map((f, idx) => (
                        <React.Fragment key={f}>
                          {idx > 0 && <span aria-hidden="true">/</span>}
                          <span className="font-mono text-emerald-300">{f}</span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}

                  {msg.error ? (
                    <div className="rounded-md border border-rose-500/30 bg-rose-950/20 px-3 py-2 text-xs text-rose-300">
                      Error: {msg.error}
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
                      {msg.content}
                    </div>
                  )}

                  {msg.actions &&
                    msg.actions.length > 0 &&
                    msg.actions.map((action) => renderActionCard(msg.id, action))}
                </div>
              );
            })
          )}

          {isGenerating && (
            <div className="rounded-lg border border-slate-800/80 bg-[#161E29]/60 px-4 py-3.5">
              <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">
                <span className="font-medium text-emerald-300">OpenCode Agent</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{selectedModel.id}</span>
                <span aria-hidden="true">·</span>
                <span>Generating response...</span>
              </div>
              <div className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-slate-300">
                {streamingText || 'Waiting for model output...'}
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Prompt Composer */}
      <div className="border-t border-slate-800/80 bg-[#111720] px-5 py-3.5">
        <div className="relative mx-auto max-w-4xl">
          {showSlashMenu && filteredCommands.length > 0 && (
            <div className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-lg border border-slate-700 bg-[#161E29]">
              {filteredCommands.map((item) => (
                <button
                  key={item.cmd}
                  type="button"
                  onClick={() => {
                    setInput('');
                    onRunSlashCommand(item.cmd);
                  }}
                  className="flex w-full items-center justify-between border-b border-slate-800/70 px-3.5 py-2 text-left text-xs last:border-b-0 hover:bg-slate-800"
                >
                  <span className="font-mono font-medium text-emerald-300">{item.cmd}</span>
                  <span className="text-slate-400">{item.desc}</span>
                </button>
              ))}
            </div>
          )}

          {attachedFiles.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Attached:</span>
              {attachedFiles.map((filePath) => (
                <span
                  key={filePath}
                  className="inline-flex items-center gap-1 rounded border border-slate-800 bg-[#0B0F14] px-2 py-0.5 font-mono text-slate-200"
                >
                  {filePath}
                  <button
                    type="button"
                    onClick={() => onRemoveAttachedFile(filePath)}
                    className="text-slate-500 hover:text-slate-200"
                    aria-label={`Remove ${filePath}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-2.5">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Ask OpenCode to write code, refactor a file, or type / for commands..."
              className="min-h-[52px] max-h-40 flex-1 resize-y rounded-lg border border-slate-800 bg-[#0B0F14] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isGenerating}
              className="flex h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <ArrowUp className="h-4 w-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
