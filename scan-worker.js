// Backup QR reader for tablets without a built-in one. Runs beside the page so the screen stays smooth.
importScripts("vendor/jsQR.js");
onmessage = e => {
  const { data, w, h } = e.data;
  let found = null;
  try { found = jsQR(new Uint8ClampedArray(data), w, h, { inversionAttempts: "attemptBoth" }); } catch { found = null; }
  postMessage(found ? found.data : "");
};
