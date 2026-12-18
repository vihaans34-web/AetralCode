import React, { useState } from 'react';
import { Check, Cpu, Cloud, Download, RefreshCw, Server, Trash2 } from 'lucide-react';
import {
  KEYLESS_MODELS,
  fetchOllamaModels,
  preloadBrowserModel,
  unloadBrowserModel,
} from '../services/aiClient';
import type { ModelOption, WebGPUProgress } from '../types/terminal';

interface ModelsViewProps {
  selectedModel: ModelOption;
  ollamaUrl: string;
  onSelectModel: (model: ModelOption) => void;
  onUpdateOllamaUrl: (url: string) => void;
  webgpuProgress: WebGPUProgress;
}

export const ModelsView: React.FC<ModelsViewProps> = ({
  selectedModel,
  ollamaUrl,
  onSelectModel,
  onUpdateOllamaUrl,
  webgpuProgress,
}) => {
  const [detectedOllamaModels, setDetectedOllamaModels] = useState<string[]>([]);
  const [ollamaStatus, setOllamaStatus] = useState<string | null>(null);
  const [checkingOllama, setCheckingOllama] = useState(false);

  const cloudModels = KEYLESS_MODELS.filter((m) => m.engine === 'pollinations');
  const browserModels = KEYLESS_MODELS.filter((m) => m.engine === 'webgpu');

  const handleDetectOllama = async () => {
    setCheckingOllama(true);
    setOllamaStatus(null);
    try {
      const models = await fetchOllamaModels(ollamaUrl);
      setDetectedOllamaModels(models);
      setOllamaStatus(
        models.length > 0
          ? `Found ${models.length} local model${models.length === 1 ? '' : 's'}.`
          : 'Connected to Ollama, but no models are pulled yet (run: ollama pull qwen2.5-coder).',
      );
    } catch (err) {
      setDetectedOllamaModels([]);
      setOllamaStatus(
        err instanceof Error
          ? `${err.message}. Start Ollama with OLLAMA_ORIGINS="*" ollama serve.`
          : 'Could not connect to Ollama.',
      );
    } finally {
      setCheckingOllama(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0B0F14] px-6 py-6">
      <div className="mx-auto max-w-4xl space-y-8">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
            Keyless AI Engines
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Every provider below operates with zero API keys. Switch between instant keyless cloud
            inference, 100% private in-browser WebGPU weights, or your local Ollama daemon.
          </p>
        </div>

        {/* 1. Keyless Cloud */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Cloud className="h-4 w-4 text-emerald-400" />
            <span>01. Keyless Cloud Gateway (Instant · Zero Setup)</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {cloudModels.map((model) => {
              const active = selectedModel.id === model.id && selectedModel.engine === model.engine;
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => onSelectModel(model)}
                  className={`flex flex-col justify-between rounded-lg border p-4 text-left transition-colors ${
                    active
                      ? 'border-emerald-500/70 bg-[#161E29]'
                      : 'border-slate-800 bg-[#111720] hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">{model.label}</span>
                      {active && <Check className="h-4 w-4 text-emerald-400" />}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {model.description}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center gap-2 font-mono text-[11px] text-slate-500">
                    <span>{model.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{model.contextLabel}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. In-Browser WebGPU */}
        <section className="space-y-3 border-t border-slate-800/80 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Cpu className="h-4 w-4 text-emerald-400" />
              <span>02. In-Browser Local AI (WebGPU / WASM · Offline After Cache)</span>
            </div>
            {webgpuProgress.status === 'ready' && (
              <button
                type="button"
                onClick={unloadBrowserModel}
                className="flex items-center gap-1 rounded border border-slate-800 px-2 py-1 text-xs text-slate-400 hover:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>Unload Model</span>
              </button>
            )}
          </div>

          {webgpuProgress.status === 'loading' && (
            <div className="rounded-lg border border-slate-800 bg-[#111720] p-3.5 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>
                  Downloading {webgpuProgress.modelId} ({webgpuProgress.device || 'detecting'}){' '}
                  {webgpuProgress.file ? `· ${webgpuProgress.file}` : ''}
                </span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {webgpuProgress.progress}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all duration-200"
                  style={{ width: `${webgpuProgress.progress}%` }}
                />
              </div>
            </div>
          )}

          {webgpuProgress.status === 'error' && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-xs text-rose-300">
              Browser model error: {webgpuProgress.error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {browserModels.map((model) => {
              const active = selectedModel.id === model.id && selectedModel.engine === model.engine;
              const isLoaded =
                webgpuProgress.status === 'ready' && webgpuProgress.modelId === model.id;
              return (
                <div
                  key={model.id}
                  className={`flex flex-col justify-between rounded-lg border p-4 transition-colors ${
                    active
                      ? 'border-emerald-500/70 bg-[#161E29]'
                      : 'border-slate-800 bg-[#111720]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">{model.label}</span>
                      {active && <Check className="h-4 w-4 text-emerald-400" />}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {model.description}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-500">
                      {isLoaded ? `Loaded (${webgpuProgress.device})` : model.contextLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => preloadBrowserModel(model.id)}
                        className="flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Download className="h-3 w-3" />
                        <span>{isLoaded ? 'Ready' : 'Preload'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectModel(model)}
                        className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
                      >
                        Use
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Local Ollama */}
        <section className="space-y-3 border-t border-slate-800/80 pt-6">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Server className="h-4 w-4 text-emerald-400" />
            <span>03. Local Ollama Daemon (Zero API Key · Your Hardware)</span>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#111720] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={ollamaUrl}
                onChange={(e) => onUpdateOllamaUrl(e.target.value)}
                placeholder="http://localhost:11434"
                className="min-w-[220px] flex-1 rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleDetectOllama}
                disabled={checkingOllama}
                className="flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checkingOllama ? 'animate-spin' : ''}`} />
                <span>Detect Local Models</span>
              </button>
            </div>

            {ollamaStatus && <p className="mt-2.5 text-xs text-slate-400">{ollamaStatus}</p>}

            {detectedOllamaModels.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {detectedOllamaModels.map((name) => {
                  const active =
                    selectedModel.engine === 'ollama' && selectedModel.id === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        onSelectModel({
                          id: name,
                          engine: 'ollama',
                          label: `Ollama (${name})`,
                          description: 'Local Ollama model running with zero API key.',
                          contextLabel: 'Local · Ollama',
                        })
                      }
                      className={`rounded-md border px-3 py-1.5 font-mono text-xs transition-colors ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-800 bg-[#0B0F14] text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
