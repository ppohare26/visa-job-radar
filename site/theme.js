// Applies a saved light/dark choice before the page paints, to avoid a flash of the wrong theme.
// "auto" (the default) follows the device setting through CSS.
try {
  const t = JSON.parse(localStorage.getItem("vjr.v1") || "{}").theme;
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch { /* storage blocked: follow the device */ }
