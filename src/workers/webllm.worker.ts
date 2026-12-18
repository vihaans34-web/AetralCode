import { pipeline, TextStreamer } from '@huggingface/transformers';

type TextGenPipeline = Awaited<ReturnType<typeof pipeline<'text-generation'>>>;

let generator: TextGenPipeline | null = null;
let loadedModelId: string | null = null;
let activeDevice: 'webgpu' | 'wasm' = 'wasm';

async function detectDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = self.navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
    if (nav.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // fallback to wasm
  }
  return 'wasm';
}

self.addEventListener('message', async (event: MessageEvent) => {
  const data = event.data as
    | { type: 'load'; modelId: string }
    | { type: 'generate'; requestId: string; modelId: string; messages: Array<{ role: string; content: string }> }
    | { type: 'unload' };

  if (data.type === 'unload') {
    generator = null;
    loadedModelId = null;
    self.postMessage({ type: 'unloaded' });
    return;
  }

  if (data.type === 'load') {
    try {
      if (generator && loadedModelId === data.modelId) {
        self.postMessage({ type: 'ready', modelId: data.modelId, device: activeDevice });
        return;
      }

      activeDevice = await detectDevice();
      self.postMessage({
        type: 'progress',
        status: 'loading',
        modelId: data.modelId,
        device: activeDevice,
        progress: 5,
        file: 'Initializing runtime...',
      });

      const pipe = await pipeline('text-generation', data.modelId, {
        device: activeDevice,
        dtype: 'q4',
        progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
          if (info.status === 'progress' && typeof info.progress === 'number') {
            self.postMessage({
              type: 'progress',
              status: 'loading',
              modelId: data.modelId,
              device: activeDevice,
              progress: Math.max(5, Math.min(99, Math.round(info.progress))),
              file: info.file,
            });
          }
        },
      });

      generator = pipe as TextGenPipeline;
      loadedModelId = data.modelId;
      self.postMessage({ type: 'ready', modelId: data.modelId, device: activeDevice });
    } catch (err) {
      generator = null;
      loadedModelId = null;
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : 'Failed to load browser model',
      });
    }
    return;
  }

  if (data.type === 'generate') {
    try {
      if (!generator || loadedModelId !== data.modelId) {
        activeDevice = await detectDevice();
        self.postMessage({
          type: 'progress',
          status: 'loading',
          modelId: data.modelId,
          device: activeDevice,
          progress: 5,
          file: 'Loading model...',
        });
        const pipe = await pipeline('text-generation', data.modelId, {
          device: activeDevice,
          dtype: 'q4',
          progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
            if (info.status === 'progress' && typeof info.progress === 'number') {
              self.postMessage({
                type: 'progress',
                status: 'loading',
                modelId: data.modelId,
                device: activeDevice,
                progress: Math.max(5, Math.min(99, Math.round(info.progress))),
                file: info.file,
              });
            }
          },
        });
        generator = pipe as TextGenPipeline;
        loadedModelId = data.modelId;
        self.postMessage({ type: 'ready', modelId: data.modelId, device: activeDevice });
      }

      let accumulated = '';
      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (token: string) => {
          accumulated += token;
          self.postMessage({
            type: 'token',
            requestId: data.requestId,
            text: accumulated,
          });
        },
      });

      const result = await generator(
        data.messages as unknown as string,
        {
          max_new_tokens: 768,
          temperature: 0.25,
          do_sample: true,
          streamer,
        } as Record<string, unknown>,
      );

      const first = Array.isArray(result) ? result[0] : result;
      const generated = (first as { generated_text?: Array<{ content?: string }> | string })?.generated_text;
      let finalText = accumulated;
      if (!finalText && Array.isArray(generated)) {
        const last = generated[generated.length - 1];
        finalText = last?.content || '';
      } else if (!finalText && typeof generated === 'string') {
        finalText = generated;
      }

      self.postMessage({
        type: 'done',
        requestId: data.requestId,
        text: finalText.trim(),
      });
    } catch (err) {
      self.postMessage({
        type: 'generate_error',
        requestId: data.requestId,
        error: err instanceof Error ? err.message : 'Browser inference failed',
      });
    }
  }
});
