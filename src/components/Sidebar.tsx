import React, { useState } from 'react';
import {
  FileCode2,
  FolderOpen,
  MessageSquarePlus,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  HardDrive,
  Laptop,
  X,
} from 'lucide-react';
import type { CodingSession, FileEntry, WorkspaceMode } from '../types/terminal';

interface SidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  workspaceMode: WorkspaceMode;
  serverAvailable: boolean;
  bridgeConnected: boolean;
  folderName: string | null;
  onSwitchWorkspaceMode: (mode: WorkspaceMode) => void;
  onPickFolder: () => void;
  onOpenDeployModal: () => void;
  sessions: CodingSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  files: FileEntry[];
  activeFilePath: string | null;
  attachedFiles: string[];
  onSelectFile: (path: string) => void;
  onToggleAttachFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onRefreshFiles: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  return `${(bytes / 1024).toFixed(1)}K`;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpenMobile,
  onCloseMobile,
  workspaceMode,
  serverAvailable,
  bridgeConnected,
  folderName,
  onSwitchWorkspaceMode,
  onPickFolder,
  onOpenDeployModal,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  files,
  activeFilePath,
  attachedFiles,
  onSelectFile,
  onToggleAttachFile,
  onCreateFile,
  onRefreshFiles,
}) => {
  const [fileQuery, setFileQuery] = useState('');
  const [isCreatingFile, setIsCreatingFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');

  const fileEntries = files.filter(
    (f) => f.type === 'file' && f.path.toLowerCase().includes(fileQuery.toLowerCase()),
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFilePath.trim().replace(/^\/+/, '');
    if (!trimmed) return;
    onCreateFile(trimmed);
    setNewFilePath('');
    setIsCreatingFile(false);
  };

  const content = (
    <aside className="flex h-full w-[268px] flex-col border-r border-slate-800/80 bg-[#111720] text-slate-200">
      {/* Workspace Mode Selector */}
      <div className="border-b border-slate-800/80 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-400">Workspace target</span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0F14] p-1">
          {serverAvailable && (
            <button
              type="button"
              onClick={() => onSwitchWorkspaceMode('server')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                workspaceMode === 'server'
                  ? 'bg-slate-800 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Server className="h-3.5 w-3.5 shrink-0" />
              <span>Server</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onSwitchWorkspaceMode('sandbox')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              workspaceMode === 'sandbox'
                ? 'bg-slate-800 text-emerald-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5 shrink-0" />
            <span>Sandbox</span>
          </button>
          <button
            type="button"
            onClick={onPickFolder}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              workspaceMode === 'browser-fs'
                ? 'bg-slate-800 text-emerald-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{folderName ? folderName : 'Folder'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (bridgeConnected) {
                onSwitchWorkspaceMode('local-bridge');
              } else {
                onOpenDeployModal();
              }
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              workspaceMode === 'local-bridge'
                ? 'bg-slate-800 text-emerald-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Laptop className="h-3.5 w-3.5 shrink-0" />
            <span>{bridgeConnected ? 'Bridge' : 'Link PC'}</span>
          </button>
        </div>
      </div>

      {/* Sessions */}
      <div className="border-b border-slate-800/80 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-400">Sessions</span>
          <button
            type="button"
            onClick={onNewSession}
            className="flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-emerald-400 hover:bg-slate-800 transition-colors"
            title="New coding session"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        </div>

        <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
          {sessions.map((s) => {
            const active = s.id === activeSessionId;
            return (
              <div
                key={s.id}
                className={`group flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                  active
                    ? 'bg-slate-800/90 text-slate-100 font-medium'
                    : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSession(s.id)}
                  className="flex-1 truncate text-left"
                >
                  {s.title}
                </button>
                {sessions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteSession(s.id)}
                    className="ml-1 hidden rounded p-0.5 text-slate-500 hover:text-rose-400 group-hover:block"
                    aria-label={`Delete session ${s.title}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Workspace Files */}
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-400">
            Files · <span className="font-mono tabular-nums">{fileEntries.length}</span>
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsCreatingFile((v) => !v)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              title="New file"
              aria-label="New file"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRefreshFiles}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              title="Refresh file tree"
              aria-label="Refresh file tree"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={fileQuery}
            onChange={(e) => setFileQuery(e.target.value)}
            placeholder="Filter files..."
            className="w-full rounded-md border border-slate-800 bg-[#0B0F14] py-1.5 pl-8 pr-2.5 text-xs text-slate-200 placeholder-slate-500 focus:border-emerald-500/60 focus:outline-none"
          />
        </div>

        {isCreatingFile && (
          <form onSubmit={handleCreateSubmit} className="mb-2 flex gap-1">
            <input
              type="text"
              value={newFilePath}
              onChange={(e) => setNewFilePath(e.target.value)}
              placeholder="src/example.ts"
              autoFocus
              className="min-w-0 flex-1 rounded-md border border-emerald-500/50 bg-[#0B0F14] px-2 py-1 font-mono text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-emerald-600 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-500"
            >
              Add
            </button>
          </form>
        )}

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
          {fileEntries.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              No matching files found.
            </div>
          ) : (
            fileEntries.map((file) => {
              const isSelected = file.path === activeFilePath;
              const isAttached = attachedFiles.includes(file.path);
              return (
                <div
                  key={file.path}
                  className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFile(file.path)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    title={file.path}
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span className="truncate font-mono">{file.path}</span>
                  </button>
                  <div className="ml-2 flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {formatBytes(file.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleAttachFile(file.path)}
                      className={`rounded p-1 transition-colors ${
                        isAttached
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-slate-500 opacity-0 hover:bg-slate-700 hover:text-slate-200 group-hover:opacity-100'
                      }`}
                      title={isAttached ? 'Remove from AI context' : 'Attach file to AI prompt'}
                      aria-label={`Attach ${file.path} to AI context`}
                    >
                      <Paperclip className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{content}</div>
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60" onClick={onCloseMobile} />
          <div className="relative z-50 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
