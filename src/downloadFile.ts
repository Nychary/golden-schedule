/** Hands a file made in the browser over to its downloads. */
export function downloadFile(fileName: string, content: BlobPart, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers start reading the file only after the click has been handled.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
