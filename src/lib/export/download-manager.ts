/**
 * Download helpers. Files are handed to the browser via object URLs — they
 * never leave the device. iOS/iPadOS get an additional Share-sheet path so
 * images can be saved to Photos.
 */

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke later: Safari reads the URL asynchronously after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function canShareFiles(blob?: Blob, filename = "image"): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function" || typeof File === "undefined") return false;
  try {
    const probe = new File([blob ?? new Blob([""], { type: "image/png" })], filename, { type: blob?.type || "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/** Opens the native share sheet (Save Image / Save to Files on iOS). */
export async function shareBlob(blob: Blob, filename: string): Promise<"shared" | "cancelled" | "unsupported"> {
  if (!canShareFiles(blob, filename)) return "unsupported";
  try {
    await navigator.share({ files: [new File([blob], filename, { type: blob.type })] });
    return "shared";
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    return "unsupported";
  }
}
