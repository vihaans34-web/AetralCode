import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Laptop, Rocket, X } from 'lucide-react';
import {
  GITHUB_PAGES_WORKFLOW,
  LOCAL_OPENCODE_SERVER_SCRIPT,
  downloadDeployBundle,
} from '../services/deployBundle';

interface DeployModalProps {
  isOpen: boolean;
  onClose: () => void;
  bridgeUrl: string;
  bridgeConnected: boolean;
  onConnectBridge: (url: string) => Promise<boolean>;
}

const GIT_COMMANDS = `git init
git add .
git commit -m "Deploy Terminal OpenCode server"
git branch -M main
git remote add origin https://github.com/vihaans34-web/Terminal.git
git push -u origin main`;

export const DeployModal: React.FC<DeployModalProps> = ({
  isOpen,
  onClose,
  bridgeUrl,
  bridgeConnected,
  onConnectBridge,
}) => {
  const [tab, setTab] = useState<'pages' | 'bridge'>('pages');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inputBridgeUrl, setInputBridgeUrl] = useState(bridgeUrl);
  const [bridgeFeedback, setBridgeFeedback] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  if (!isOpen) return null;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTestBridge = async () => {
    setConnecting(true);
    setBridgeFeedback(null);
    const ok = await onConnectBridge(inputBridgeUrl);
    setConnecting(false);
    setBridgeFeedback(
      ok
        ? 'Connected to local OpenCode bridge. Sidebar workspace switched to your local machine.'
        : 'Could not reach bridge. Run `node opencode-server.mjs` in your project directory first.',
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#111720] text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              Install to vihaans34-web.github.io/Terminal
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Publish the keyless web terminal to GitHub Pages and optionally link a local bridge.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close deployment modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-slate-800 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('pages')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'pages' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>GitHub Pages Hosting</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('bridge')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'bridge' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Laptop className="h-3.5 w-3.5" />
            <span>Local OpenCode Bridge</span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 text-xs">
          {tab === 'pages' ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
                <div>
                  <div className="font-medium text-slate-200">
                    Pre-configured for https://vihaans34-web.github.io/Terminal
                  </div>
                  <div className="mt-1 text-slate-400">
                    Uses relative Vite base paths (`base: &apos;./&apos;`) and includes{' '}
                    <code className="font-mono text-slate-200">.github/workflows/deploy.yml</code>.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadDeployBundle}
                  className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Deploy Kit (.zip)</span>
                </button>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">
                    1. Push repository to vihaans34-web/Terminal
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('git', GIT_COMMANDS)}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-200"
                  >
                    {copiedKey === 'git' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'git' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0B0F14] p-3.5 font-mono leading-relaxed text-slate-300">
                  {GIT_COMMANDS}
                </pre>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">
                    2. Enable GitHub Actions in repository Pages settings
                  </span>
                  <a
                    href="https://github.com/vihaans34-web/Terminal/settings/pages"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-emerald-400 hover:underline"
                  >
                    <span>Open Pages Settings</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Under <strong className="text-slate-200">Settings &rarr; Pages &rarr; Source</strong>,
                  choose <strong className="text-slate-200">GitHub Actions</strong>. Every push to{' '}
                  <code className="font-mono text-slate-200">main</code> will deploy directly to{' '}
                  <code className="font-mono text-emerald-300">
                    https://vihaans34-web.github.io/Terminal
                  </code>
                  .
                </p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">
                    Workflow file (.github/workflows/deploy.yml)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('yml', GITHUB_PAGES_WORKFLOW)}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-200"
                  >
                    {copiedKey === 'yml' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'yml' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F14] p-3.5 font-mono leading-relaxed text-slate-400">
                  {GITHUB_PAGES_WORKFLOW}
                </pre>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <p className="leading-relaxed text-slate-400">
                GitHub Pages serves static web files, so running{' '}
                <code className="font-mono text-slate-200">node opencode-server.mjs</code> on your
                computer lets <code className="font-mono text-slate-200">vihaans34-web.github.io/Terminal</code>{' '}
                read/write real files, run local commands, and proxy local Ollama models.
              </p>

              <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
                <div className="mb-2 font-medium text-slate-200">Connect running bridge</div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={inputBridgeUrl}
                    onChange={(e) => setInputBridgeUrl(e.target.value)}
                    className="min-w-[220px] flex-1 rounded-md border border-slate-800 bg-[#111720] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleTestBridge}
                    disabled={connecting}
                    className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
                  >
                    {connecting
                      ? 'Connecting...'
                      : bridgeConnected
                        ? 'Reconnect Bridge'
                        : 'Connect Bridge'}
                  </button>
                </div>
                {bridgeFeedback && (
                  <p className="mt-2 text-xs text-slate-300">{bridgeFeedback}</p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">
                    opencode-server.mjs (Zero dependencies · Node 18+)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('bridge', LOCAL_OPENCODE_SERVER_SCRIPT)}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-200"
                  >
                    {copiedKey === 'bridge' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'bridge' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="max-h-64 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F14] p-3.5 font-mono leading-relaxed text-slate-400">
                  {LOCAL_OPENCODE_SERVER_SCRIPT}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
