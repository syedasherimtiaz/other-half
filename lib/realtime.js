import { EventEmitter } from "node:events";

const emitter = globalThis.__otherHalfRealtime || new EventEmitter();
emitter.setMaxListeners(200);
globalThis.__otherHalfRealtime = emitter;

export function publishSessionEvent(sessionId, eventType, payload = {}) {
  emitter.emit(`session:${sessionId}`, {
    type: eventType,
    payload,
    timestamp: Date.now(),
  });
}

export function subscribeSessionEvents(sessionId, listener) {
  const channel = `session:${sessionId}`;
  emitter.on(channel, listener);
  return () => {
    emitter.off(channel, listener);
  };
}
