import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { check } from "@tauri-apps/plugin-updater";

export const isTauriDesktop = (): boolean =>
  typeof window !== "undefined" && ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);

export const isAndroidNative = (): boolean =>
  !isTauriDesktop() && Capacitor.isNativePlatform();

export const hasNativeLanRadar = (): boolean =>
  isAndroidNative() || isTauriDesktop();

const tryParseJson = (raw: string): unknown => {
  const trimmed = raw.trim();
  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
};

export const platformHttp = {
  async post(options: {
    url: string;
    headers?: Record<string, string>;
    data?: unknown;
    connectTimeout?: number;
    readTimeout?: number;
  }): Promise<{ status: number; data: any }> {
    if (isTauriDesktop()) {
      const res = await invoke<{ status: number; data: string }>("native_http_request", {
        method: "POST",
        url: options.url,
        body: options.data !== undefined ? JSON.stringify(options.data) : null,
        timeoutMs: options.connectTimeout ?? 6000
      });
      return { status: res.status, data: tryParseJson(res.data) };
    }
    return CapacitorHttp.post({
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
  },

  async get(options: {
    url: string;
    headers?: Record<string, string>;
    connectTimeout?: number;
    readTimeout?: number;
  }): Promise<{ status: number; data: any }> {
    if (isTauriDesktop()) {
      const res = await invoke<{ status: number; data: string }>("native_http_request", {
        method: "GET",
        url: options.url,
        body: null,
        timeoutMs: options.connectTimeout ?? 8000
      });
      return { status: res.status, data: tryParseJson(res.data) };
    }
    return CapacitorHttp.get(options);
  }
};

export async function discoverMatrixOnLan(
  androidDiscoverFn: () => Promise<{ found: boolean; ip: string; onMatrixAp?: boolean; message: string }>
): Promise<{ found: boolean; ip: string; onMatrixAp?: boolean; message: string }> {
  if (isTauriDesktop()) {
    try {
      const ip = await invoke<string>("discover_matrix");
      const cleanIp = ip.trim();
      return {
        found: cleanIp.length > 0,
        ip: cleanIp,
        onMatrixAp: false,
        message: `Letreiro localizado automaticamente (${cleanIp})!`
      };
    } catch (err: unknown) {
      return {
        found: false,
        ip: "",
        onMatrixAp: false,
        message: err instanceof Error ? err.message : String(err)
      };
    }
  }
  if (isAndroidNative()) {
    return androidDiscoverFn();
  }
  return {
    found: false,
    ip: "",
    onMatrixAp: false,
    message: "Radar UDP disponível no aplicativo instalado (Android ou Windows)."
  };
}

export async function syncDesktopTrayState(connected: boolean, ip: string, apiKey: string): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    await invoke("set_config", { ip, apiKey });
    await invoke("set_tray_status", { running: connected, ip });
  } catch (err) {
    console.warn("[Tauri Tray] Aviso ao sincronizar bandeja:", err);
  }
}

export function listenDesktopEvents(handlers: {
  onTrayIconChange: (iconId: string) => void;
  onUrgentDialog: () => void;
}): () => void {
  if (!isTauriDesktop()) return () => {};
  let disposed = false;
  const unlisteners: Array<() => void> = [];

  listen<string>("tray-change-icon", (ev) => {
    if (!disposed && ev.payload) handlers.onTrayIconChange(ev.payload);
  }).then((u) => {
    if (disposed) u();
    else unlisteners.push(u);
  });

  listen("show-urgent-dialog", () => {
    if (!disposed) handlers.onUrgentDialog();
  }).then((u) => {
    if (disposed) u();
    else unlisteners.push(u);
  });

  return () => {
    disposed = true;
    unlisteners.forEach((fn) => fn());
  };
}

async function decodeBase64FirmwareBytes(base64Data: string): Promise<number[]> {
  const binaryStr = atob(base64Data);
  const raw = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    raw[i] = binaryStr.charCodeAt(i);
  }
  if (raw.length > 2 && raw[0] === 0x1f && raw[1] === 0x8b && typeof DecompressionStream !== "undefined") {
    const ds = new DecompressionStream("gzip");
    const decompressedStream = new Blob([raw]).stream().pipeThrough(ds);
    const ab = await new Response(decompressedStream).arrayBuffer();
    return Array.from(new Uint8Array(ab));
  }
  return Array.from(raw);
}

export async function flashFirmwareViaDesktop(options: {
  baudRate: number;
  base64Data?: string;
  onProgress: (progress: number, cleanLine: string) => void;
}): Promise<string> {
  let maxPct = 5;
  const unlisten = await listen<string>("flash-log", (ev) => {
    const clean = (ev.payload || "").replace(/\[=*>.*?\]\s*/g, "").trim();
    if (!clean) return;
    const match = clean.match(/(\d+)(?:\.\d+)?\s*%/);
    if (match && match[1]) {
      const parsed = parseInt(match[1], 10);
      if (parsed > maxPct && parsed <= 100) maxPct = parsed;
    }
    options.onProgress(maxPct, clean);
  });

  try {
    const customBinBytes = options.base64Data
      ? await decodeBase64FirmwareBytes(options.base64Data)
      : null;
    const summary = await invoke<string>("flash_firmware", {
      baudRate: options.baudRate,
      customBinBytes
    });
    return summary;
  } finally {
    unlisten();
  }
}

export interface DesktopOtaHandle {
  version: string;
  notes: string;
  downloadAndInstall: (onPct: (pct: number, dlMb: string, totMb: string) => void) => Promise<void>;
}

export async function checkDesktopOtaUpdate(): Promise<DesktopOtaHandle | null> {
  if (!isTauriDesktop()) return null;
  const update = await check();
  if (!update) return null;

  return {
    version: String(update.version).replace(/^v/i, ""),
    notes: update.body || "Nova atualização disponível para Windows Desktop!",
    async downloadAndInstall(onPct) {
      let totalBytes = 0;
      let downloadedBytes = 0;
      await update.downloadAndInstall((ev: any) => {
        if (ev.event === "Started") {
          totalBytes = Number(ev.data?.contentLength || 0);
        } else if (ev.event === "Progress") {
          downloadedBytes += Number(ev.data?.chunkLength || 0);
          const pct = totalBytes > 0 ? Math.min(99, Math.max(1, Math.round((downloadedBytes * 100) / totalBytes))) : 50;
          const dlMb = (downloadedBytes / 1048576).toFixed(1);
          const totMb = totalBytes > 0 ? (totalBytes / 1048576).toFixed(1) : "?";
          onPct(pct, dlMb, totMb);
        } else if (ev.event === "Finished") {
          const mb = (downloadedBytes / 1048576).toFixed(1);
          onPct(100, mb, mb);
        }
      });
    }
  };
}

export async function openExternalLink(url: string): Promise<void> {
  if (!url) return;
  if (isTauriDesktop()) {
    try {
      await openUrl(url);
      return;
    } catch {}
  }
  window.open(url, "_blank");
}