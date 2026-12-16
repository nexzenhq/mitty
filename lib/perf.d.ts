// Build-time flag defined by wxt.config.ts when MITTY_PERF=1.
// In normal builds Vite constant-folds this to `false` and strips all hooks.

interface PerfWorkerEntry {
  type: string;
  q?: string;
  scope?: string;
  ms: number;
}

interface PerfUsageWriteEntry {
  ms: number;
  bytes: number;
  ok: boolean;
}

declare global {
  const __MITTY_PERF__: boolean;
  var __boot: number | undefined;
  var __perfWorker: PerfWorkerEntry[] | undefined;
  var __perfUsageWrites: PerfUsageWriteEntry[] | undefined;
  interface Window {
    __perfRendered?: string;
  }
}

export {};
