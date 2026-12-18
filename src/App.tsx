import { useCallback, useEffect, useState } from 'react';
import { PanelLeft } from 'lucide-react';
import { AgentView } from './components/AgentView';
import { DeployModal } from './components/DeployModal';
import { EditorView } from './components/EditorView';
import { ModelsView } from './components/ModelsView';
import { ShellView } from './components/ShellView';
import { Sidebar } from './components/Sidebar';
import {
  KEYLESS_MODELS,
  buildOpenCodeSystemPrompt,
  generateKeylessChat,
  parseProposedActions,
  subscribeWebGPUProgress,
} from './services/aiClient';
import {
  checkServerHealth,
  deleteWorkspaceFile,
  executeWorkspaceCommand,
  listWorkspaceFiles,
  pickBrowserDirectory,
  readWorkspaceFile,
  writeWorkspaceFile,
} from './services/workspaceClient';
import type {
  ChatMessage,
  CodingSession,
  FileEntry,
  ModelOption,
  ShellEntry,
  WebGPUProgress,
  WorkspaceMode,
} from './types/terminal';

type ActiveTab = 'agent' | 'editor' | 'shell' | 'models';

const SESSIONS_STORAGE_KEY = 'opencode_terminal_sessions_v1';
const MODEL_STORAGE_KEY = 'opencode_terminal_model_v1';
const OLLAMA_URL_STORAGE_KEY = 'opencode_terminal_ollama_url_v1';

function createEmptySession(index = 1): CodingSession {
  const now = Date.now();
  return {
    id: `sess-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: `Session ${index}`,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadInitialSessions(): CodingSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CodingSession[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [createEmptySession(1)];
}

function loadInitialModel(): ModelOption {
  try {
    const raw = localStorage.getItem(MODEL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ModelOption;
      if (parsed && parsed.id && parsed.engine) return parsed;
    }
  } catch {
    // ignore
  }
  return KEYLESS_MODELS[0];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('agent');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [deployModalOpen, setDeployModalOpen] = useState(false);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('sandbox');
  const [serverAvailable, setServerAvailable] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState('http://localhost:4096');
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [folderName, setFolderName] = useState<string | null>(null);

  const [sessions, setSessions] = useState<CodingSession[]>(loadInitialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => loadInitialSessions()[0].id);

  const [files, setFiles] = useState<FileEntry[]>([]);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [activeFileContent, setActiveFileContent] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);

  const [selectedModel, setSelectedModel] = useState<ModelOption>(loadInitialModel);
  const [ollamaUrl, setOllamaUrl] = useState<string>(
    () => localStorage.getItem(OLLAMA_URL_STORAGE_KEY) || 'http://localhost:11434',
  );
  const [webgpuProgress, setWebgpuProgress] = useState<WebGPUProgress>({
    status: 'idle',
    modelId: null,
    device: null,
    progress: 0,
  });

  const [autoApplyEdits, setAutoApplyEdits] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');

  const [shellHistory, setShellHistory] = useState<ShellEntry[]>([]);
  const [isShellRunning, setIsShellRunning] = useState(false);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];

  useEffect(() => {
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
  }, [sessions]);

  useEffect(() => {
    localStorage.setItem(MODEL_STORAGE_KEY, JSON.stringify(selectedModel));
  }, [selectedModel]);

  useEffect(() => {
    localStorage.setItem(OLLAMA_URL_STORAGE_KEY, ollamaUrl);
  }, [ollamaUrl]);

  useEffect(() => {
    return subscribeWebGPUProgress(setWebgpuProgress);
  }, []);

  const refreshFiles = useCallback(
    async (modeOverride?: WorkspaceMode, bridgeOverride?: string) => {
      const targetMode = modeOverride ?? workspaceMode;
      const targetBridge = bridgeOverride ?? bridgeUrl;
      try {
        const list = await listWorkspaceFiles(targetMode, targetBridge);
        setFiles(list);
      } catch {
        setFiles([]);
      }
    },
    [workspaceMode, bridgeUrl],
  );

  // Probe server mode & local bridge on initial mount
  useEffect(() => {
    let cancelled = false;
    async function detectBackends() {
      const serverHealth = await checkServerHealth('');
      if (!cancelled && serverHealth.ok) {
        setServerAvailable(true);
        setWorkspaceMode('server');
        const list = await listWorkspaceFiles('server');
        if (!cancelled) setFiles(list);
        return;
      }

      const bridgeHealth = await checkServerHealth(bridgeUrl);
      if (!cancelled && bridgeHealth.ok) {
        setBridgeConnected(true);
        setWorkspaceMode('local-bridge');
        const list = await listWorkspaceFiles('local-bridge', bridgeUrl);
        if (!cancelled) setFiles(list);
        return;
      }

      if (!cancelled) {
        const list = await listWorkspaceFiles('sandbox');
        setFiles(list);
      }
    }
    detectBackends();
    return () => {
      cancelled = true;
    };
  }, [bridgeUrl]);

  const handleSwitchWorkspaceMode = async (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    setActiveFilePath(null);
    setActiveFileContent('');
    await refreshFiles(mode);
  };

  const handlePickFolder = async () => {
    try {
      const name = await pickBrowserDirectory();
      setFolderName(name);
      setWorkspaceMode('browser-fs');
      setActiveFilePath(null);
      setActiveFileContent('');
      await refreshFiles('browser-fs');
    } catch (err) {
      appendSystemMessage(
        err instanceof Error ? err.message : 'Unable to open local folder.',
      );
    }
  };

  const handleConnectBridge = async (url: string): Promise<boolean> => {
    const clean = url.trim().replace(/\/+$/, '');
    const health = await checkServerHealth(clean);
    if (health.ok) {
      setBridgeUrl(clean);
      setBridgeConnected(true);
      setWorkspaceMode('local-bridge');
      await refreshFiles('local-bridge', clean);
      return true;
    }
    setBridgeConnected(false);
    return false;
  };

  const handleSelectFile = async (path: string) => {
    try {
      const content = await readWorkspaceFile(workspaceMode, path, bridgeUrl);
      setActiveFilePath(path);
      setActiveFileContent(content);
      setActiveTab('editor');
      setMobileSidebarOpen(false);
    } catch (err) {
      appendSystemMessage(err instanceof Error ? err.message : `Failed to open ${path}`);
    }
  };

  const handleCreateFile = async (path: string) => {
    await writeWorkspaceFile(workspaceMode, path, '', bridgeUrl);
    await refreshFiles();
    setActiveFilePath(path);
    setActiveFileContent('');
    setActiveTab('editor');
  };

  const handleSaveFile = async (path: string, content: string) => {
    await writeWorkspaceFile(workspaceMode, path, content, bridgeUrl);
    setActiveFileContent(content);
    await refreshFiles();
  };

  const handleDeleteFile = async (path: string) => {
    await deleteWorkspaceFile(workspaceMode, path, bridgeUrl);
    if (activeFilePath === path) {
      setActiveFilePath(null);
      setActiveFileContent('');
    }
    setAttachedFiles((prev) => prev.filter((p) => p !== path));
    await refreshFiles();
  };

  const handleToggleAttachFile = (path: string) => {
    setAttachedFiles((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path],
    );
  };

  const appendMessageToSession = (sessionId: string, message: ChatMessage, newTitle?: string) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              title: newTitle ?? s.title,
              updatedAt: Date.now(),
              messages: [...s.messages, message],
            }
          : s,
      ),
    );
  };

  const appendSystemMessage = (text: string) => {
    appendMessageToSession(activeSession.id, {
      id: `sys-${Date.now()}`,
      role: 'system',
      content: text,
      timestamp: Date.now(),
    });
  };

  const handleNewSession = () => {
    const next = createEmptySession(sessions.length + 1);
    setSessions((prev) => [next, ...prev]);
    setActiveSessionId(next.id);
    setActiveTab('agent');
    setMobileSidebarOpen(false);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (filtered.length === 0) return [createEmptySession(1)];
      if (activeSessionId === id) {
        setActiveSessionId(filtered[0].id);
      }
      return filtered;
    });
  };

  const handleApplyWriteAction = async (
    messageId: string,
    actionId: string,
    path: string,
    content: string,
  ) => {
    await writeWorkspaceFile(workspaceMode, path, content, bridgeUrl);
    await refreshFiles();
    if (activeFilePath === path) {
      setActiveFileContent(content);
    }
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      actions: m.actions?.map((a) =>
                        a.id === actionId && a.kind === 'write' ? { ...a, applied: true } : a,
                      ),
                    }
                  : m,
              ),
            }
          : s,
      ),
    );
  };

  const handleRunExecAction = async (messageId: string, actionId: string, command: string) => {
    const res = await executeWorkspaceCommand(workspaceMode, command, bridgeUrl);
    const combined = [res.stdout, res.stderr].filter(Boolean).join('\n');
    setShellHistory((prev) => [
      ...prev,
      {
        id: `sh-${Date.now()}`,
        command,
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        timestamp: Date.now(),
        mode: workspaceMode,
      },
    ]);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      actions: m.actions?.map((a) =>
                        a.id === actionId && a.kind === 'exec'
                          ? { ...a, output: combined, exitCode: res.exitCode }
                          : a,
                      ),
                    }
                  : m,
              ),
            }
          : s,
      ),
    );
  };

  const handleSendMessage = async (prompt: string) => {
    if (isGenerating) return;
    const sessionId = activeSession.id;
    const isFirstMsg = activeSession.messages.length === 0;
    const nextTitle = isFirstMsg
      ? prompt.slice(0, 34) + (prompt.length > 34 ? '...' : '')
      : undefined;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
      attachedFiles: attachedFiles.length > 0 ? [...attachedFiles] : undefined,
    };

    appendMessageToSession(sessionId, userMsg, nextTitle);
    setIsGenerating(true);
    setStreamingText('');

    const startTime = performance.now();
    try {
      const attachedContents: Array<{ path: string; content: string }> = [];
      for (const filePath of attachedFiles) {
        try {
          const content = await readWorkspaceFile(workspaceMode, filePath, bridgeUrl);
          attachedContents.push({ path: filePath, content });
        } catch {
          // skip unreadable attached files
        }
      }

      const systemPrompt = buildOpenCodeSystemPrompt(files, attachedContents, workspaceMode);
      const historyMessages = activeSession.messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-10)
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

      const replyText = await generateKeylessChat({
        engine: selectedModel.engine,
        model: selectedModel.id,
        messages: [
          { role: 'system', content: systemPrompt },
          ...historyMessages,
          { role: 'user', content: prompt },
        ],
        hasServerApi: serverAvailable,
        localBridgeUrl: bridgeConnected ? bridgeUrl : undefined,
        ollamaUrl,
        onStreamToken: (partial) => setStreamingText(partial),
      });

      const actions = parseProposedActions(replyText);
      const assistantMsgId = `ast-${Date.now()}`;
      const durationMs = Math.round(performance.now() - startTime);

      if (autoApplyEdits) {
        for (const action of actions) {
          if (action.kind === 'write') {
            await writeWorkspaceFile(workspaceMode, action.path, action.content, bridgeUrl);
            action.applied = true;
          }
        }
        if (actions.some((a) => a.kind === 'write')) {
          await refreshFiles();
        }
      }

      appendMessageToSession(sessionId, {
        id: assistantMsgId,
        role: 'assistant',
        content: replyText || '(empty response)',
        timestamp: Date.now(),
        model: selectedModel.id,
        engine: selectedModel.engine,
        durationMs,
        actions: actions.length > 0 ? actions : undefined,
      });
    } catch (err) {
      appendMessageToSession(sessionId, {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        model: selectedModel.id,
        engine: selectedModel.engine,
        error: err instanceof Error ? err.message : 'Request failed',
      });
    } finally {
      setIsGenerating(false);
      setStreamingText('');
    }
  };

  const handleRunSlashCommand = (rawCmd: string) => {
    const cmd = rawCmd.trim().toLowerCase();
    if (cmd === '/clear') {
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSession.id ? { ...s, messages: [] } : s)),
      );
      return;
    }
    if (cmd === '/new') {
      handleNewSession();
      return;
    }
    if (cmd === '/models') {
      setActiveTab('models');
      return;
    }
    if (cmd === '/install') {
      setDeployModalOpen(true);
      return;
    }
    if (cmd === '/init') {
      handleSendMessage(
        'Inspect the workspace file tree and summarize the architecture, entry points, and next steps.',
      );
      return;
    }
    if (cmd === '/export') {
      const md = activeSession.messages
        .map((m) => `### ${m.role.toUpperCase()}\n\n${m.content}\n`)
        .join('\n---\n\n');
      const blob = new Blob([md || '# Empty Session\n'], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeSession.title.toLowerCase().replace(/\s+/g, '-')}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }
    if (cmd === '/help') {
      appendSystemMessage(
        [
          'Available Slash Commands:',
          '/help    - Show command list',
          '/init    - Scan workspace and summarize architecture',
          '/models  - Switch keyless AI engines (Cloud, WebGPU, Ollama)',
          '/clear   - Clear messages in current session',
          '/new     - Create a new coding session',
          '/export  - Export session transcript as Markdown',
          '/install - Open vihaans34-web.github.io/Terminal deployment guide',
        ].join('\n'),
      );
      return;
    }
    appendSystemMessage(`Unknown command: ${rawCmd}. Type /help to see available commands.`);
  };

  const handleExecuteShell = async (command: string) => {
    setIsShellRunning(true);
    try {
      const res = await executeWorkspaceCommand(workspaceMode, command, bridgeUrl);
      setShellHistory((prev) => [
        ...prev,
        {
          id: `sh-${Date.now()}`,
          command,
          stdout: res.stdout,
          stderr: res.stderr,
          exitCode: res.exitCode,
          timestamp: Date.now(),
          mode: workspaceMode,
        },
      ]);
      await refreshFiles();
    } finally {
      setIsShellRunning(false);
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0B0F14] text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-800/80 bg-[#111720] px-5">
        {/* Zone 1: Brand wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
            aria-label="Open workspace sidebar"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <span className="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            Terminal
          </span>
        </div>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'agent', label: 'Agent' },
              { id: 'editor', label: 'Editor' },
              { id: 'shell', label: 'Shell' },
              { id: 'models', label: 'Models' },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 py-4 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-emerald-400 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setDeployModalOpen(true)}
            className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
          >
            Install to GitHub
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          isOpenMobile={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          workspaceMode={workspaceMode}
          serverAvailable={serverAvailable}
          bridgeConnected={bridgeConnected}
          folderName={folderName}
          onSwitchWorkspaceMode={handleSwitchWorkspaceMode}
          onPickFolder={handlePickFolder}
          onOpenDeployModal={() => setDeployModalOpen(true)}
          sessions={sessions}
          activeSessionId={activeSession.id}
          onSelectSession={(id) => {
            setActiveSessionId(id);
            setActiveTab('agent');
            setMobileSidebarOpen(false);
          }}
          onNewSession={handleNewSession}
          onDeleteSession={handleDeleteSession}
          files={files}
          activeFilePath={activeFilePath}
          attachedFiles={attachedFiles}
          onSelectFile={handleSelectFile}
          onToggleAttachFile={handleToggleAttachFile}
          onCreateFile={handleCreateFile}
          onRefreshFiles={() => refreshFiles()}
        />

        <main className="min-w-0 flex-1 overflow-hidden">
          {activeTab === 'agent' && (
            <AgentView
              messages={activeSession.messages}
              isGenerating={isGenerating}
              streamingText={streamingText}
              selectedModel={selectedModel}
              attachedFiles={attachedFiles}
              autoApplyEdits={autoApplyEdits}
              webgpuProgress={webgpuProgress}
              onToggleAutoApply={() => setAutoApplyEdits((v) => !v)}
              onRemoveAttachedFile={(path) =>
                setAttachedFiles((prev) => prev.filter((p) => p !== path))
              }
              onSendMessage={handleSendMessage}
              onRunSlashCommand={handleRunSlashCommand}
              onApplyWriteAction={handleApplyWriteAction}
              onRunExecAction={handleRunExecAction}
              onOpenModels={() => setActiveTab('models')}
            />
          )}

          {activeTab === 'editor' && (
            <EditorView
              filePath={activeFilePath}
              savedContent={activeFileContent}
              onSaveFile={handleSaveFile}
              onDeleteFile={handleDeleteFile}
              onAskAiAboutFile={(path) => {
                setAttachedFiles((prev) => (prev.includes(path) ? prev : [...prev, path]));
                setActiveTab('agent');
              }}
            />
          )}

          {activeTab === 'shell' && (
            <ShellView
              workspaceMode={workspaceMode}
              history={shellHistory}
              isRunning={isShellRunning}
              onExecute={handleExecuteShell}
              onClear={() => setShellHistory([])}
            />
          )}

          {activeTab === 'models' && (
            <ModelsView
              selectedModel={selectedModel}
              ollamaUrl={ollamaUrl}
              onSelectModel={(model) => {
                setSelectedModel(model);
                setActiveTab('agent');
              }}
              onUpdateOllamaUrl={setOllamaUrl}
              webgpuProgress={webgpuProgress}
            />
          )}
        </main>
      </div>

      <DeployModal
        isOpen={deployModalOpen}
        onClose={() => setDeployModalOpen(false)}
        bridgeUrl={bridgeUrl}
        bridgeConnected={bridgeConnected}
        onConnectBridge={handleConnectBridge}
      />
    </div>
  );
}
