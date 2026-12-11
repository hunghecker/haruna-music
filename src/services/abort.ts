// Android WebView versions supported by our JS bundle may lack the newer
// AbortSignal static methods. Keep cancellation working without crashing React effects.
export function throwIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Request aborted', 'AbortError');
}

export function timeoutSignal(milliseconds: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(milliseconds);
  const controller = new AbortController();
  setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), milliseconds);
  return controller.signal;
}

export function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  const controller = new AbortController();
  const cleanup = () => signals.forEach(signal => signal.removeEventListener('abort', abort));
  const abort = () => {
    const source = signals.find(signal => signal.aborted);
    controller.abort(source?.reason ?? new DOMException('Request aborted', 'AbortError'));
    cleanup();
  };
  for (const signal of signals) {
    if (signal.aborted) { abort(); break; }
    signal.addEventListener('abort', abort, { once: true });
  }
  return controller.signal;
}
