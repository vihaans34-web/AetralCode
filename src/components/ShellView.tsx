import React, { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Trash2 } from 'lucide-react';
import type { ShellEntry, WorkspaceMode } from '../types/terminal';

interface ShellViewProps {
  workspaceMode: WorkspaceMode;
  history: ShellEntry[];
  isRunning: boolean;
  onExecute: (command: string) => Promise<void>;
  onClear: () => void;
}

const QUICK_COMMANDS = ['ls', 'pwd', 'opencode status', 'help'];

export const ShellView: React.FC<ShellViewProps> = ({
  workspaceMode,
  history,
  isRunning,
  onExecute,
  onClear,
}) => {
  const [command, setCommand] = useState('');
  const [cmdHistoryIdx, setCmdHistoryIdx] = useState<number>(-1);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = command.trim();
    if (!trimmed || isRunning) return;
    if (trimmed === 'clear') {
      setCommand('');
      onClear();
      return;
    }
    setCommand('');
    setCmdHistoryIdx(-1);
    await onExecute(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const pastCmds = history.map((h) => h.command);
    if (pastCmds.length === 0) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIdx = cmdHistoryIdx === -1 ? pastCmds.length - 1 : Math.max(0, cmdHistoryIdx - 1);
      setCmdHistoryIdx(nextIdx);
      setCommand(pastCmds[nextIdx] || '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdHistoryIdx === -1) return;
      const nextIdx = cmdHistoryIdx + 1;
      if (nextIdx >= pastCmds.length) {
        setCmdHistoryIdx(-1);
        setCommand('');
      } else {
        setCmdHistoryIdx(nextIdx);
        setCommand(pastCmds[nextIdx] || '');
      }
    }
  };

  const modeLabel =
    workspaceMode === 'server'
      ? 'Express Server Shell'
      : workspaceMode === 'local-bridge'
        ? 'Local Bridge Shell (localhost:4096)'
        : 'Browser Virtual Shell';

  return (
    <div className="flex h-full flex-col bg-[#0B0F14]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#111720] px-5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-slate-200">{modeLabel}</span>
          <span aria-hidden="true">·</span>
          <span>Run workspace commands or type help</span>
        </div>

        <div className="flex items-center gap-2">
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => onExecute(cmd)}
              className="rounded border border-slate-800 bg-[#0B0F14] px-2 py-1 font-mono text-xs text-slate-300 hover:border-slate-700 hover:text-slate-100 whitespace-nowrap"
            >
              {cmd}
            </button>
          ))}
          <button
            type="button"
            onClick={onClear}
            className="flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5 font-mono text-xs">
        {history.length === 0 ? (
          <div className="text-slate-500">
            Terminal ready. Type <span className="text-slate-300">help</span> or{' '}
            <span className="text-slate-300">ls</span> below to inspect the workspace.
          </div>
        ) : (
          <div className="space-y-4">
            {history.map((entry) => (
              <div key={entry.id} className="border-b border-slate-800/60 pb-3 last:border-b-0">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-slate-100">
                    <span className="text-emerald-400">$</span>
                    <span>{entry.command}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] tabular-nums text-slate-500">
                    <span className={entry.exitCode === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      exit {entry.exitCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                  </div>
                </div>

                {entry.stdout && (
                  <pre className="mt-2 whitespace-pre-wrap break-words text-slate-300">
                    {entry.stdout}
                  </pre>
                )}
                {entry.stderr && (
                  <pre className="mt-2 whitespace-pre-wrap break-words text-rose-400">
                    {entry.stderr}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-3 border-t border-slate-800/80 bg-[#111720] px-5 py-3"
      >
        <span className="font-mono text-sm text-emerald-400">$</span>
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Enter shell command (e.g. ls, cat README.md, node src/main.ts)..."
          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!command.trim() || isRunning}
          className="flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
        >
          <CornerDownLeft className="h-3.5 w-3.5" />
          <span>{isRunning ? 'Running...' : 'Execute'}</span>
        </button>
      </form>
    </div>
  );
};
