/**
 * Client wrapper for the `/api/ingest` endpoint (YouTube transcripts & web articles).
 */
export const ingestExternalUrl = async (url) => {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    throw new Error('Please enter a valid URL.');
  }

  let response;
  try {
    response = await fetch('/api/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmed }),
    });
  } catch {
    throw new Error('Network error while contacting the ingestion service.');
  }

  const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error('The ingestion service is unavailable on this static preview.');
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || `Failed to ingest URL (${response.status}).`);
  }

  return data;
};
