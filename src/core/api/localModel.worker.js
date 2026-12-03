import {
  AutoProcessor,
  Qwen3_5ForConditionalGeneration,
  TextStreamer,
} from '@huggingface/transformers';

const MODEL_ID = 'onnx-community/Qwen3.5-0.8B-ONNX';
const MODEL_REVISION = 'c0d619322dad7c4441a8841a53fc59772ddddcc0';
let processor;
let model;
let loading;

const reportProgress = (event) => {
  self.postMessage({
    type: 'progress',
    progress: Math.round(event?.progress || 0),
    message: event?.file || 'Preparing local model…',
  });
};

const loadModel = () => {
  if (model && processor) return Promise.resolve();
  if (loading) return loading;

  loading = (async () => {
    processor = await AutoProcessor.from_pretrained(MODEL_ID, {
      revision: MODEL_REVISION,
      progress_callback: reportProgress,
    });
    model = await Qwen3_5ForConditionalGeneration.from_pretrained(MODEL_ID, {
      revision: MODEL_REVISION,
      dtype: {
        embed_tokens: 'q4',
        vision_encoder: 'fp16',
        decoder_model_merged: 'q4',
      },
      device: 'webgpu',
      progress_callback: reportProgress,
    });
  })().catch((error) => {
    loading = null;
    processor = null;
    model = null;
    throw error;
  });

  return loading;
};

self.onmessage = async ({ data }) => {
  if (data?.type === 'load') {
    try {
      await loadModel();
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'load-error', error: error?.message || 'Could not load the local model.' });
    }
    return;
  }

  if (data?.type !== 'explain') return;

  try {
    await loadModel();
    const conversation = [{
      role: 'user',
      content: [{
        type: 'text',
        text: `Explain this study excerpt in simpler language. Use one short analogy if it helps. Stick to the excerpt and say when it does not contain enough information.\n\nTopic: ${data.topic}\nExcerpt:\n${data.text}`,
      }],
    }];
    const prompt = processor.apply_chat_template(conversation, { add_generation_prompt: true });
    const inputs = await processor(prompt);
    const streamer = new TextStreamer(processor.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (token) => self.postMessage({ type: 'token', id: data.id, token }),
    });

    await model.generate({ ...inputs, max_new_tokens: 220, do_sample: false, streamer });
    self.postMessage({ type: 'complete', id: data.id });
  } catch (error) {
    self.postMessage({ type: 'request-error', id: data.id, error: error?.message || 'Local explanation failed.' });
  }
};
