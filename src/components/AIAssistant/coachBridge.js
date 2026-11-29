/**
 * The AI coach is lazily loaded, so a page can ask it to open before its
 * listener is attached. Keep the request pending until the coach mounts.
 */
let pendingOpenRequest = false;
let pendingPrompt = '';

export const openAICoach = (prompt = '') => {
  pendingOpenRequest = true;
  if (typeof prompt === 'string' && prompt.trim()) {
    pendingPrompt = prompt.trim();
  }
  window.dispatchEvent(new CustomEvent('open-ai-coach', { detail: { prompt: pendingPrompt } }));
};

export const consumeAICoachRequest = () => {
  const wasPending = pendingOpenRequest;
  pendingOpenRequest = false;
  return wasPending;
};

export const consumeAICoachPrompt = () => {
  const prompt = pendingPrompt;
  pendingPrompt = '';
  return prompt;
};
