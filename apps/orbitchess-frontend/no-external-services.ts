// The hosted browser-only pilot does not initialize inherited telemetry or auth.
export const captureEvent = () => undefined;
export const setUser = () => undefined;
export const signOut = () => Promise.resolve();
