// On-demand, local-only device diagnostics. No account data, telemetry or network requests.
export function frameSummary(gaps) {
  const valid = gaps.filter(n => Number.isFinite(n) && n > 0).sort((a,b) => a-b);
  if (valid.length < 5) return null;
  return { samples: valid.length, p95: Math.round(valid[Math.ceil(valid.length * .95)-1]), max: Math.round(valid[valid.length-1]) };
}

export function sampleFrames(env = globalThis, duration = 650) {
  return new Promise(resolve => {
    if (typeof env.requestAnimationFrame !== "function" || env.document?.visibilityState === "hidden") return resolve(null);
    let frame, timer, start, previous, finished = false;
    const gaps = [];
    const finish = value => {
      if (finished) return;
      finished = true;
      if (frame !== undefined) env.cancelAnimationFrame?.(frame);
      env.clearTimeout(timer);
      env.document?.removeEventListener?.("visibilitychange", visibility);
      resolve(value);
    };
    const visibility = () => { if (env.document?.visibilityState === "hidden") finish(null); };
    const tick = stamp => {
      if (finished) return;
      if (env.document?.visibilityState === "hidden" || !Number.isFinite(stamp)) return finish(null);
      if (start === undefined) start = stamp;
      if (previous !== undefined) gaps.push(stamp - previous);
      previous = stamp;
      if (stamp - start >= duration) return finish(frameSummary(gaps));
      frame = env.requestAnimationFrame(tick);
    };
    timer = env.setTimeout(() => finish(null), duration + 900);
    env.document?.addEventListener?.("visibilitychange", visibility);
    frame = env.requestAnimationFrame(tick);
  });
}

export async function storageUsageMiB(env = globalThis) {
  const storage = env.navigator?.storage;
  if (typeof storage?.estimate !== "function") return null;
  let timer;
  try {
    const estimate = await Promise.race([
      Promise.resolve().then(() => storage.estimate()),
      new Promise(resolve => { timer = env.setTimeout(() => resolve(null), 900); })
    ]);
    return Number.isFinite(estimate?.usage) && estimate.usage >= 0
      ? Math.round(estimate.usage / 1048576 * 10) / 10 : null;
  } catch (_) { return null; }
  finally { if (timer !== undefined) env.clearTimeout(timer); }
}

export function documentReadyMs(env = globalThis) {
  try {
    const entry = env.performance?.getEntriesByType?.("navigation")?.[0];
    return Number.isFinite(entry?.domInteractive) && entry.domInteractive > 0 ? Math.round(entry.domInteractive) : null;
  } catch (_) { return null; }
}

export async function collectDeviceHealth(env = globalThis) {
  const [frames, storageMiB] = await Promise.all([sampleFrames(env), storageUsageMiB(env)]);
  return { frames, storageMiB, documentMs: documentReadyMs(env) };
}

export function formatDeviceHealth(report) {
  const {frames, storageMiB, documentMs} = report;
  return [
    frames ? "Fluidez durante la prueba: intervalo p95 " + frames.p95 + " ms; máximo " + frames.max + " ms (" + frames.samples + " muestras)." : "Fluidez: sin muestra suficiente; mantén la pantalla abierta y vuelve a probar.",
    documentMs === null ? "Carga inicial del documento: no disponible." : "Carga inicial del documento: " + documentMs + " ms (no mide la apertura de chats).",
    storageMiB === null ? "Almacenamiento web local: no disponible." : "Almacenamiento web local estimado: " + storageMiB + " MiB (todo el origen web, no el tamaño de la APK)."
  ];
}
