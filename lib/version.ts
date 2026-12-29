declare const __GYMHACK_VERSION__: string

// The unbundled Node test runner does not run Vite.
export const appVersion = typeof __GYMHACK_VERSION__ === "string" ? __GYMHACK_VERSION__ : "development"
