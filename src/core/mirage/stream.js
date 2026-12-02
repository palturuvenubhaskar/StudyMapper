// Run describe() and report progress as events, shared by the Node worker
// thread and the browser Web Worker:
//   { type: 'stage', stage: 'perceive' | 'decode' }, { type: 'token', text }, then
//   { type: 'result', result, meta }. Throws on failure.
export function describeWithEvents(model, image, options, post) {
  const tok = model.tokenizer;
  // decode the running text and send only the new suffix (keeps multi-byte characters whole)
  let run = [], sent = '';
  const flush = (final) => {
    const text = tok.decode(run);
    if (!final && text.endsWith('�')) return;
    if (text.length > sent.length) post({ type: 'token', text: text.slice(sent.length) });
    sent = text;
  };
  post({ type: 'stage', stage: 'perceive' });
  let started = false;
  const result = model.describe(image, options, {
    onToken: (t) => {
      if (!started) {
        started = true;
        post({ type: 'stage', stage: 'decode' });
        post({ type: 'token', text: `<think>lang: ${options?.language ?? 'en'}` });
      }
      if (t >= model.refBase) {
        flush(true);
        post({ type: 'token', text: `⟨r${t - model.refBase}⟩` });
        run = []; sent = '';
        return;
      }
      run.push(t);
      flush(false);
    },
  });
  flush(true);
  post({ type: 'result', result, meta: result._meta });
  return result;
}
