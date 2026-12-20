// Saving / copying chart images and CSV through the DBX Host Bridge when available,
// with a browser download fallback for the SDK dev host / web host.
//
// Why not just <a download>? Inside DBX's desktop WebView the sandboxed iframe's
// data:/blob: downloads are not reliable; the host exposes fileTransfer.beginSave
// (native save dialog + chunked writes) and copyImage (system clipboard image).

interface HostFileTransfer {
  beginSave?: (options: { name?: string; contentType?: string; size?: number }) => Promise<{ handleId: string; chunkBytes?: number } | null>;
  write?: (handleId: string, offset: number, data: Uint8Array | string) => Promise<unknown>;
  finish?: (handleId: string) => Promise<unknown>;
  cancel?: (handleId: string) => Promise<unknown>;
}

interface HostApi {
  capabilities?: Record<string, any>;
  fileTransfer?: HostFileTransfer;
  copyImage?: (options: any, data?: any) => Promise<any>;
}

function hostApi(): HostApi | null {
  if (typeof window === "undefined") return null;
  return (window as any).dbxPlugin ?? null;
}

/** Decode a `data:image/png;base64,...` URL into raw bytes. */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = String(dataUrl || "").split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * Save bytes to a file chosen by the user.
 * - Desktop DBX: host fileTransfer (native save dialog + chunked writes)
 * - Dev host / web: browser download fallback
 * Resolves "cancelled" when the user cancels the native save dialog.
 */
export async function saveBytes(bytes: Uint8Array, fileName: string, contentType: string): Promise<"saved" | "cancelled"> {
  const api = hostApi();
  const ft = api?.fileTransfer;
  const hostCanSave =
    !!ft &&
    typeof ft.beginSave === "function" &&
    typeof ft.write === "function" &&
    typeof ft.finish === "function" &&
    api?.capabilities?.fileTransfer?.beginSave !== false;
  if (hostCanSave) {
    try {
      const target = await ft!.beginSave!({ name: fileName, contentType, size: bytes.byteLength });
      if (!target || !target.handleId) return "cancelled";
      const chunk = Math.max(1024, Math.min(4 * 1024 * 1024, Number(target.chunkBytes) || 1024 * 1024));
      let offset = 0;
      try {
        while (offset < bytes.byteLength) {
          const part = bytes.subarray(offset, Math.min(bytes.byteLength, offset + chunk));
          await ft!.write!(target.handleId, offset, part);
          offset += part.byteLength;
        }
        await ft!.finish!(target.handleId);
      } catch (e) {
        try {
          await ft!.cancel?.(target.handleId);
        } catch {
          /* ignore */
        }
        throw e;
      }
      return "saved";
    } catch (e) {
      // Host save failed (unavailable/broken) — fall back to the browser download below.
      console.warn("[DBX Charts] host file save failed, falling back to browser download", e);
    }
  }
  // Browser fallback
  const blob = new Blob([bytes as unknown as BlobPart], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "saved";
}

/**
 * Copy PNG bytes to the system clipboard (full chart image, not a canvas layer).
 * Uses the DBX host copyImage bridge first, then the browser Clipboard API.
 */
export async function copyPngBytes(bytes: Uint8Array): Promise<boolean> {
  const api = hostApi();
  if (api && typeof api.copyImage === "function" && api.capabilities?.clipboardImageWrite !== false) {
    try {
      await api.copyImage({ contentType: "image/png" }, bytes);
      return true;
    } catch (e) {
      console.warn("[DBX Charts] host copyImage failed", e);
    }
  }
  try {
    const nav: any = typeof navigator !== "undefined" ? navigator : null;
    if (nav?.clipboard?.write && typeof ClipboardItem !== "undefined") {
      await nav.clipboard.write([new ClipboardItem({ "image/png": new Blob([bytes as unknown as BlobPart], { type: "image/png" }) })]);
      return true;
    }
  } catch (e) {
    console.warn("[DBX Charts] browser clipboard image write failed", e);
  }
  return false;
}

/** CSV of the chart's currently displayed datasets: series, x, y. */
export function chartDocCsv(doc: { datasets?: Array<{ name?: string; xValues?: unknown[]; values?: unknown[] }> }): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ["series,x,y"];
  for (const ds of doc.datasets || []) {
    const xs = ds.xValues || [];
    const ys = ds.values || [];
    for (let i = 0; i < xs.length; i += 1) lines.push(`${esc(ds.name)},${esc(xs[i])},${esc(ys[i])}`);
  }
  return "\uFEFF" + lines.join("\r\n");
}
