import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  Rocket,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import {
  GITHUB_PAGES_WORKFLOW,
  INSTALL_BASE_URL,
  INSTALL_COMMAND,
  UNINSTALL_COMMAND,
  downloadDeployBundle,
  fetchInstallAsset,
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

const CLI_QUICKSTART = `terminal-ai                  # Interactive keyless AI coding REPL
terminal-ai "explain repo"   # One-shot coding prompt
terminal-ai serve            # Local OpenCode server (port 4096)
terminal-ai models           # List keyless cloud & local Ollama models`;

export const DeployModal: React.FC<DeployModalProps> = ({
  isOpen,
  onClose,
  bridgeUrl,
  bridgeConnected,
  onConnectBridge,
}) => {
  const [tab, setTab] = useState<'curl' | 'pages' | 'bridge'>('curl');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inputBridgeUrl, setInputBridgeUrl] = useState(bridgeUrl);
  const [bridgeFeedback, setBridgeFeedback] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [installScript, setInstallScript] = useState<string>('');
  const [serverScript, setServerScript] = useState<string>('');
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setScriptError(null);
    Promise.all([
      fetchInstallAsset('install'),
      fetchInstallAsset('cli/opencode-server.mjs'),
    ])
      .then(([inst, srv]) => {
        if (!cancelled) {
          setInstallScript(inst);
          setServerScript(srv);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setScriptError(err instanceof Error ? err.message : 'Unable to preview installer files');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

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

  const handleDownload = async () => {
    setDownloading(true);
    setScriptError(null);
    try {
      await downloadDeployBundle();
    } catch (err) {
      setScriptError(err instanceof Error ? err.message : 'Failed to generate deploy kit');
    } finally {
      setDownloading(false);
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
        : 'Could not reach bridge. Run `terminal-ai serve` or `node opencode-server.mjs` first.',
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#111720] text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              Install Terminal CLI &amp; Web Server
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              One-line curl installer and GitHub Pages bundle for {INSTALL_BASE_URL}.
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

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('curl')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'curl' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <TerminalIcon className="h-3.5 w-3.5" />
            <span>One-Line Install</span>
          </button>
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
            <span>Local Bridge</span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 text-xs">
          {scriptError && (
            <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-950/20 px-3 py-2 text-rose-300">
              {scriptError}
            </div>
          )}

          {tab === 'curl' && (
            <div className="space-y-5">
              <div className="rounded-lg border border-emerald-500/30 bg-[#0B0F14] p-4">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="font-medium text-slate-200">
                    Install via curl (macOS, Linux, WSL · requires Node.js 18+)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('curl', INSTALL_COMMAND)}
                    className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
                  >
                    {copiedKey === 'curl' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'curl' ? 'Copied' : 'Copy Command'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto rounded border border-slate-800 bg-[#111720] px-3.5 py-2.5 font-mono text-sm text-emerald-300">
                  {INSTALL_COMMAND}
                </pre>
                <p className="mt-2.5 leading-relaxed text-slate-400">
                  Downloads the zero-dependency keyless CLI (<code className="font-mono text-slate-200">opencode-terminal.mjs</code>)
                  and local bridge server (<code className="font-mono text-slate-200">opencode-server.mjs</code>),
                  verifies syntax with <code className="font-mono text-slate-200">node --check</code>, and installs{' '}
                  <code className="font-mono text-slate-200">terminal-ai</code> into{' '}
                  <code className="font-mono text-slate-200">~/.local/bin</code>.
                </p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">Quick start commands</span>
                  <button
                    type="button"
                    onClick={() => copyText('quickstart', CLI_QUICKSTART)}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-200"
                  >
                    {copiedKey === 'quickstart' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'quickstart' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0B0F14] p-3.5 font-mono leading-relaxed text-slate-300">
                  {CLI_QUICKSTART}
                </pre>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">Uninstall</span>
                  <button
                    type="button"
                    onClick={() => copyText('uninstall', UNINSTALL_COMMAND)}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-200"
                  >
                    {copiedKey === 'uninstall' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'uninstall' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0B0F14] px-3.5 py-2.5 font-mono text-slate-300">
                  {UNINSTALL_COMMAND}
                </pre>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">
                    Hosted installer script (public/install)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('installScript', installScript)}
                    disabled={!installScript}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-200 disabled:opacity-40"
                  >
                    {copiedKey === 'installScript' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'installScript' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="max-h-52 overflow-auto rounded-lg border border-slate-800 bg-[#0B0F14] p-3.5 font-mono leading-relaxed text-slate-400">
                  {installScript || 'Loading installer script...'}
                </pre>
              </div>
            </div>
          )}

          {tab === 'pages' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
                <div>
                  <div className="font-medium text-slate-200">
                    Pre-configured for {INSTALL_BASE_URL}
                  </div>
                  <div className="mt-1 text-slate-400">
                    Deploys the web app, <code className="font-mono text-slate-200">/install</code>, and{' '}
                    <code className="font-mono text-slate-200">/cli/*.mjs</code> automatically.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={downloading}
                  className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{downloading ? 'Packaging...' : 'Download Deploy Kit (.zip)'}</span>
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
                <p className="leading-relaxed text-slate-400">
                  Under <strong className="text-slate-200">Settings &rarr; Pages &rarr; Source</strong>,
                  choose <strong className="text-slate-200">GitHub Actions</strong>. Once deployed,
                  your curl installer goes live at{' '}
                  <code className="font-mono text-emerald-300">{INSTALL_BASE_URL}/install</code>.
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
          )}

          {tab === 'bridge' && (
            <div className="space-y-5">
              <p className="leading-relaxed text-slate-400">
                After installing via <code className="font-mono text-slate-200">curl</code>, run{' '}
                <code className="font-mono text-slate-200">terminal-ai serve</code> (or{' '}
                <code className="font-mono text-slate-200">node opencode-server.mjs</code>) in any
                project folder to connect <code className="font-mono text-slate-200">{INSTALL_BASE_URL}</code>{' '}
                to real local files, allowlisted shell commands, and Ollama.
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
                {bridgeFeedback && <p className="mt-2 text-xs text-slate-300">{bridgeFeedback}</p>}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-300">
                    opencode-server.mjs (Zero dependencies · Node 18+)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('bridge', serverScript)}
                    disabled={!serverScript}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-200 disabled:opacity-40"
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
                  {serverScript || 'Loading bridge script...'}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
