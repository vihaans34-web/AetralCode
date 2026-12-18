import React, { useEffect, useState } from 'react';
import { FileCode2, Paperclip, Save, Sparkles, Trash2 } from 'lucide-react';

interface EditorViewProps {
  filePath: string | null;
  savedContent: string;
  onSaveFile: (path: string, content: string) => Promise<void>;
  onDeleteFile: (path: string) => Promise<void>;
  onAskAiAboutFile: (path: string) => void;
}

export const EditorView: React.FC<EditorViewProps> = ({
  filePath,
  savedContent,
  onSaveFile,
  onDeleteFile,
  onAskAiAboutFile,
}) => {
  const [draft, setDraft] = useState(savedContent);
  const [viewMode, setViewMode] = useState<'edit' | 'diff'>('edit');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(savedContent);
    setSaveNotice(null);
  }, [filePath, savedContent]);

  const isDirty = draft !== savedContent;
  const lines = draft.split('\n');

  const handleSave = async () => {
    if (!filePath || saving) return;
    setSaving(true);
    try {
      await onSaveFile(filePath, draft);
      setSaveNotice('Saved');
      setTimeout(() => setSaveNotice(null), 1500);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!filePath) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#0B0F14] px-6 text-center">
        <FileCode2 className="mb-3 h-8 w-8 text-slate-600" />
        <h2 className="font-display text-lg font-semibold text-slate-200">No file selected</h2>
        <p className="mt-1 max-w-md text-xs text-slate-400">
          Select a file from the left explorer or create a new one to inspect, edit, or attach it
          to the OpenCode agent.
        </p>
      </div>
    );
  }

  const savedLines = savedContent.split('\n');
  const draftLines = draft.split('\n');
  const maxDiffLines = Math.max(savedLines.length, draftLines.length);

  return (
    <div className="flex h-full flex-col bg-[#0B0F14]">
      {/* Editor Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#111720] px-5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span className="font-mono font-medium text-slate-100">{filePath}</span>
          {isDirty && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400">Unsaved changes</span>
            </>
          )}
          {saveNotice && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400">{saveNotice}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-md bg-[#0B0F14] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                viewMode === 'edit' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Code
            </button>
            <button
              type="button"
              onClick={() => setViewMode('diff')}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                viewMode === 'diff' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Diff
            </button>
          </div>

          <button
            type="button"
            onClick={() => onAskAiAboutFile(filePath)}
            className="flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-700 transition-colors whitespace-nowrap"
          >
            <Paperclip className="h-3.5 w-3.5 text-emerald-400" />
            <span>Ask Agent</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={!isDirty || saving}
            className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => onDeleteFile(filePath)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400 transition-colors"
            title="Delete file"
            aria-label={`Delete ${filePath}`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Editor Body */}
      {viewMode === 'edit' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div
            aria-hidden="true"
            className="select-none border-r border-slate-800/80 bg-[#0D1219] px-3 py-4 text-right font-mono text-xs leading-6 tabular-nums text-slate-600 overflow-hidden"
          >
            {lines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            className="h-full w-full resize-none bg-[#0B0F14] p-4 font-mono text-xs leading-6 text-slate-100 focus:outline-none"
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto p-4 font-mono text-xs leading-6">
          {!isDirty ? (
            <div className="flex items-center gap-2 text-slate-400">
              <Sparkles className="h-4 w-4 text-slate-500" />
              <span>Working copy matches saved file.</span>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-[#111720]">
              {Array.from({ length: maxDiffLines }).map((_, idx) => {
                const oldLine = savedLines[idx];
                const newLine = draftLines[idx];
                if (oldLine === newLine) {
                  return (
                    <div key={idx} className="flex border-b border-slate-800/40 px-3 text-slate-400">
                      <span className="w-10 shrink-0 tabular-nums text-slate-600">{idx + 1}</span>
                      <span className="whitespace-pre-wrap">{newLine ?? ''}</span>
                    </div>
                  );
                }
                return (
                  <React.Fragment key={idx}>
                    {oldLine !== undefined && (
                      <div className="flex bg-rose-950/30 px-3 text-rose-300">
                        <span className="w-10 shrink-0 tabular-nums text-rose-500">- {idx + 1}</span>
                        <span className="whitespace-pre-wrap">{oldLine}</span>
                      </div>
                    )}
                    {newLine !== undefined && (
                      <div className="flex bg-emerald-950/30 px-3 text-emerald-300">
                        <span className="w-10 shrink-0 tabular-nums text-emerald-500">+ {idx + 1}</span>
                        <span className="whitespace-pre-wrap">{newLine}</span>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
