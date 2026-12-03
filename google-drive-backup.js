(() => {
  "use strict";

  const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
  const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
  const BACKUP_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
  const ITERATIONS = 240000;
  const OVERRIDE_KEY = "klk-drive-media-overrides-v1";
  const $ = (id) => document.getElementById(id);
  const tr = (message) => typeof window.klkTranslate === "function" ? window.klkTranslate(message) : message;
  let plugin = null;

  try {
    if (window.Capacitor && typeof window.Capacitor.registerPlugin === "function") {
      plugin = window.Capacitor.registerPlugin("GoogleDriveBackup");
    }
  } catch (error) {
    console.warn("Google Drive no está disponible en esta plataforma.", error);
  }

  function setStatus(message) {
    const status = $("settingsStatus");
    if (status) status.textContent = tr(message);
  }

  function currentUser() {
    const user = typeof auth !== "undefined" && auth.currentUser;
    if (!user) throw new Error(tr("Inicia sesión en KLK antes de respaldar tus archivos."));
    return user;
  }

  async function authorize() {
    if (!plugin || typeof plugin.authorize !== "function") {
      throw new Error(tr("El respaldo de Google Drive solo está disponible en el APK Android actualizado."));
    }
    const result = await plugin.authorize();
    if (!result || !result.accessToken) throw new Error(tr("Google no autorizó el acceso a Drive."));
    return result.accessToken;
  }

  async function driveRequest(token, url, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", "Bearer " + token);
    const response = await fetch(url, {...options, headers});
    if (!response.ok) {
      let detail = "";
      try {
        const body = await response.json();
        detail = body?.error?.message || body?.error || "";
      } catch {}
      throw new Error(detail || "Google Drive no pudo completar la operación (" + response.status + ").");
    }
    return response;
  }

  async function listFiles(token, query) {
    const files = [];
    let pageToken = "";
    do {
      const params = new URLSearchParams({
        spaces: "appDataFolder",
        pageSize: "1000",
        fields: "nextPageToken,files(id,name,mimeType,size,modifiedTime,description,appProperties)",
        q: query
      });
      if (pageToken) params.set("pageToken", pageToken);
      const response = await driveRequest(token, DRIVE_API + "?" + params.toString());
      const data = await response.json();
      files.push(...(data.files || []));
      pageToken = data.nextPageToken || "";
    } while (pageToken);
    return files;
  }

  async function uploadBlob(token, blob, name, description, appProperties) {
    const metadata = {
      name,
      mimeType: "application/octet-stream",
      parents: ["appDataFolder"],
      description: description || "",
      appProperties
    };
    const response = await driveRequest(token, DRIVE_UPLOAD + "?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,description,appProperties", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "application/octet-stream",
        "X-Upload-Content-Length": String(blob.size)
      },
      body: JSON.stringify(metadata)
    });
    const uploadUrl = response.headers.get("Location");
    if (!uploadUrl) throw new Error("Google Drive no devolvió la dirección de carga resumible.");
    const uploaded = await driveRequest(token, uploadUrl, {
      method: "PUT",
      headers: {"Content-Type": "application/octet-stream"},
      body: blob
    });
    return uploaded.json();
  }

  async function downloadBlob(token, fileId) {
    const url = DRIVE_API + "/" + encodeURIComponent(fileId) + "?alt=media";
    const response = await driveRequest(token, url);
    return response.blob();
  }

  async function deleteFile(token, fileId) {
    await driveRequest(token, DRIVE_API + "/" + encodeURIComponent(fileId), {method: "DELETE"});
  }

  function bytesToBase64(value) {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    let output = "";
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      output += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }
    return btoa(output);
  }

  function base64ToBytes(value) {
    const raw = atob(value);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  async function deriveEncryptionKey(passphrase, salt) {
    const material = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      {name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256"},
      material,
      {name: "AES-GCM", length: 256},
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptBytes(key, bytes, iv) {
    const encrypted = await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, bytes);
    return new Blob([encrypted], {type: "application/octet-stream"});
  }

  async function decryptBytes(key, blob, iv) {
    const encrypted = await blob.arrayBuffer();
    return new Uint8Array(await crypto.subtle.decrypt({name: "AES-GCM", iv}, key, encrypted));
  }

  function passphraseFromUser(confirmPassphrase) {
    const promptText = confirmPassphrase
      ? "Crea una clave de respaldo de al menos 12 caracteres. Guárdala fuera del teléfono; KLK no puede recuperarla."
      : "Escribe la clave que usaste al crear la copia de Google Drive.";
    const passphrase = window.prompt(tr(promptText));
    if (!passphrase) return null;
    if (confirmPassphrase) {
      if (passphrase.length < 12) throw new Error(tr("La clave debe tener al menos 12 caracteres."));
      const confirmation = window.prompt(tr("Vuelve a escribir la clave de respaldo."));
      if (confirmation !== passphrase) throw new Error(tr("Las claves no coinciden."));
    }
    return passphrase;
  }

  async function getSignedDownloadUrl(user, conversationId, path) {
    const response = await fetch(SUPABASE_URL + "/functions/v1/media", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_PUBLISHABLE_KEY,
        "Authorization": "Bearer " + await user.getIdToken()
      },
      body: JSON.stringify({action: "create-download-url", path, conversationId})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.signedUrl) throw new Error(data.error || "No se pudo leer un adjunto de Supabase.");
    return data.signedUrl;
  }

  async function collectMedia(user) {
    const conversations = await db.collection("conversations")
      .where("members", "array-contains", user.uid).get();
    const media = [];
    for (const conversation of conversations.docs) {
      const conversationId = conversation.id;
      let lastDocument = null;
      while (true) {
        let query = db.collection("conversations").doc(conversationId).collection("messages")
          .orderBy(firebase.firestore.FieldPath.documentId()).limit(250);
        if (lastDocument) query = query.startAfter(lastDocument);
        const page = await query.get();
        if (page.empty) break;
        for (const doc of page.docs) {
          const data = doc.data();
          if (!["image", "audio", "file"].includes(data.type) || typeof data.storagePath !== "string") continue;
          if (data.expiresAt?.toDate && data.expiresAt.toDate().getTime() <= Date.now()) continue;
          media.push({
            conversationId,
            messageId: doc.id,
            originalPath: data.storagePath,
            type: data.type,
            mimeType: data.mimeType || "application/octet-stream",
            fileName: data.fileName || (data.type === "image" ? "foto" : data.type === "audio" ? "nota-de-voz" : "archivo"),
            size: Number(data.size) || 0,
            duration: Number(data.duration) || 0
          });
        }
        lastDocument = page.docs[page.docs.length - 1];
        if (page.size < 250) break;
      }
    }
    return media;
  }

  async function cleanupRun(token, runId) {
    try {
      const files = await listFiles(token, "appProperties has { key='klkBackup' and value='media' }");
      const manifests = await listFiles(token, "appProperties has { key='klkBackup' and value='manifest' }");
      await Promise.all([...files, ...manifests]
        .filter(file => file.appProperties?.backupRunId === runId)
        .map(file => deleteFile(token, file.id).catch(() => {})));
    } catch {}
  }

  async function backupMedia() {
    let token, runId = crypto.randomUUID();
    const user = currentUser();
    const passphrase = passphraseFromUser(true);
    if (!passphrase) return;
    if (!crypto.subtle || !crypto.getRandomValues) throw new Error(tr("Este teléfono no permite cifrar la copia de seguridad."));
    setStatus("Conectando con tu cuenta Google…");
    token = await authorize();

    const entries = await collectMedia(user);
    if (!entries.length) {
      setStatus("No hay fotos, audios ni archivos activos para respaldar.");
      return;
    }

    const oldMedia = await listFiles(token, "appProperties has { key='klkBackup' and value='media' }");
    const oldManifests = await listFiles(token, "appProperties has { key='klkBackup' and value='manifest' }");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveEncryptionKey(passphrase, salt);
    const encryptedEntries = [];
    let created = 0;

    try {
      for (const [index, entry] of entries.entries()) {
        setStatus("Cifrando y guardando archivos en Drive… " + (index + 1) + " de " + entries.length);
        const signedUrl = await getSignedDownloadUrl(user, entry.conversationId, entry.originalPath);
        const sourceResponse = await fetch(signedUrl);
        if (!sourceResponse.ok) throw new Error("Supabase no permitió descargar " + entry.fileName + ".");
        const sourceBlob = await sourceResponse.blob();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const encryptedBlob = await encryptBytes(key, await sourceBlob.arrayBuffer(), iv);
        const driveFile = await uploadBlob(
          token,
          encryptedBlob,
          "klk-media-" + crypto.randomUUID() + ".enc",
          "",
          {klkBackup: "media", backupRunId: runId}
        );
        created++;
        encryptedEntries.push({
          driveFileId: driveFile.id,
          conversationId: entry.conversationId,
          messageId: entry.messageId,
          originalPath: entry.originalPath,
          type: entry.type,
          mimeType: entry.mimeType,
          fileName: entry.fileName,
          size: entry.size || sourceBlob.size,
          duration: entry.duration || 0,
          iv: bytesToBase64(iv)
        });
      }

      const manifest = {
        version: 1,
        ownerUid: user.uid,
        createdAt: new Date().toISOString(),
        backupRunId: runId,
        iterations: ITERATIONS,
        salt: bytesToBase64(salt),
        files: encryptedEntries
      };
      const manifestIv = crypto.getRandomValues(new Uint8Array(12));
      const manifestBlob = await encryptBytes(key, new TextEncoder().encode(JSON.stringify(manifest)), manifestIv);
      const description = JSON.stringify({
        format: "klk-drive-media-backup-v1",
        salt: bytesToBase64(salt),
        iv: bytesToBase64(manifestIv),
        iterations: ITERATIONS,
        ownerUid: user.uid
      });
      const manifestFile = await uploadBlob(
        token,
        manifestBlob,
        "klk-manifest-" + runId + ".enc",
        description,
        {klkBackup: "manifest", backupRunId: runId}
      );

      await Promise.all([...oldMedia, ...oldManifests]
        .map(file => deleteFile(token, file.id).catch(() => {})));
      setStatus("Copia cifrada completada: " + encryptedEntries.length + " archivos guardados en Google Drive.");
    } catch (error) {
      if (created) await cleanupRun(token, runId);
      throw error;
    }
  }

  function readOverrides() {
    try {
      const value = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || "{}");
      return value && typeof value === "object" ? value : {};
    } catch {
      return {};
    }
  }

  function saveOverrides(value) {
    localStorage.setItem(OVERRIDE_KEY, JSON.stringify(value));
    window.klkDriveMediaOverrides = value;
  }

  async function createSupabaseUpload(user, item, bytes) {
    const file = new File([bytes], item.fileName || "archivo", {type: item.mimeType || "application/octet-stream"});
    const response = await fetch(SUPABASE_URL + "/functions/v1/media", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_PUBLISHABLE_KEY,
        "Authorization": "Bearer " + await user.getIdToken()
      },
      body: JSON.stringify({
        action: "create-upload",
        type: item.type,
        size: file.size,
        mimeType: file.type,
        conversationId: item.conversationId
      })
    });
    const signed = await response.json().catch(() => ({}));
    if (!response.ok || !signed.path || !signed.token) throw new Error(signed.error || "No se pudo preparar la restauración en Supabase.");
    const {error} = await getSupabaseClient().storage.from("Chat-media")
      .uploadToSignedUrl(signed.path, signed.token, file, {contentType: file.type});
    if (error) throw error;
    return {storagePath: signed.path, mimeType: file.type, fileName: file.name, size: file.size};
  }

  async function restoreMedia() {
    const user = currentUser();
    const passphrase = passphraseFromUser(false);
    if (!passphrase) return;
    setStatus("Buscando tu copia en Google Drive…");
    const token = await authorize();
    const manifests = await listFiles(token, "appProperties has { key='klkBackup' and value='manifest' }");
    manifests.sort((a, b) => String(b.modifiedTime || "").localeCompare(String(a.modifiedTime || "")));
    if (!manifests.length) throw new Error(tr("No encontré una copia de KLK en esta cuenta Google."));
    const latest = manifests[0];
    let header;
    try {
      header = JSON.parse(latest.description || "{}");
    } catch {
      throw new Error(tr("El índice de la copia no se puede leer."));
    }
    if (header.format !== "klk-drive-media-backup-v1" || header.ownerUid !== user.uid) {
      throw new Error(tr("La copia pertenece a otra cuenta KLK o no tiene un formato compatible."));
    }

    const salt = base64ToBytes(header.salt);
    const iv = base64ToBytes(header.iv);
    const key = await deriveEncryptionKey(passphrase, salt);
    let manifest;
    try {
      const encryptedManifest = await downloadBlob(token, latest.id);
      const clear = await decryptBytes(key, encryptedManifest, iv);
      manifest = JSON.parse(new TextDecoder().decode(clear));
    } catch {
      throw new Error(tr("No se pudo descifrar la copia. Comprueba la clave de respaldo."));
    }
    if (manifest.ownerUid !== user.uid || !Array.isArray(manifest.files)) {
      throw new Error(tr("El contenido de la copia no corresponde a esta cuenta KLK."));
    }

    const overrides = readOverrides();
    let restored = 0, skipped = 0;
    for (const [index, item] of manifest.files.entries()) {
      setStatus("Descifrando y restaurando archivos… " + (index + 1) + " de " + manifest.files.length);
      const messageRef = db.collection("conversations").doc(item.conversationId)
        .collection("messages").doc(item.messageId);
      const messageSnapshot = await messageRef.get().catch(() => null);
      if (!messageSnapshot || !messageSnapshot.exists) { skipped++; continue; }
      try {
        const encryptedBlob = await downloadBlob(token, item.driveFileId);
        const clearBytes = await decryptBytes(key, encryptedBlob, base64ToBytes(item.iv));
        const target = await createSupabaseUpload(user, item, clearBytes);
        overrides[item.conversationId + ":" + item.messageId] = target;
        restored++;
      } catch (error) {
        console.warn("No se pudo restaurar un adjunto de KLK:", item.messageId, error);
        skipped++;
      }
    }
    saveOverrides(overrides);
    if (typeof window.loadMessages === "function") window.loadMessages();
    setStatus("Restauración terminada: " + restored + " archivos recuperados" + (skipped ? " y " + skipped + " omitidos." : "."));
  }

  async function deleteBackup() {
    if (!window.confirm(tr("¿Eliminar de forma permanente la copia cifrada de KLK de esta cuenta Google? Esta acción no borra tus chats ni los medios que sigan en KLK."))) return;
    setStatus("Eliminando la copia guardada en Google Drive…");
    const token = await authorize();
    const media = await listFiles(token, "appProperties has { key='klkBackup' and value='media' }");
    const manifests = await listFiles(token, "appProperties has { key='klkBackup' and value='manifest' }");
    await Promise.all([...media, ...manifests].map(file => deleteFile(token, file.id)));
    setStatus("Se eliminó la copia de KLK de Google Drive.");
  }

  async function disconnectGoogle() {
    if (!plugin || typeof plugin.disconnect !== "function") throw new Error("Google Drive solo está disponible en el APK Android.");
    await plugin.disconnect();
    setStatus("Se desconectó Google Drive de KLK. La copia guardada no se borró.");
  }

  function install() {
    const backup = $("backupMediaGoogleDrive");
    const restore = $("restoreMediaGoogleDrive");
    const disconnect = $("disconnectMediaGoogleDrive");
    const removeBackup = $("deleteMediaGoogleDrive");
    if (!backup || backup.dataset.ready === "true") return;
    backup.dataset.ready = "true";
    backup.addEventListener("click", async () => {
      backup.disabled = true;
      if (restore) restore.disabled = true;
      try { await backupMedia(); }
      catch (error) { setStatus("No se pudo crear la copia: " + (error?.message || "error desconocido")); }
      finally { backup.disabled = false; if (restore) restore.disabled = false; }
    });
    restore?.addEventListener("click", async () => {
      restore.disabled = true;
      if (backup) backup.disabled = true;
      try { await restoreMedia(); }
      catch (error) { setStatus("No se pudo restaurar la copia: " + (error?.message || "error desconocido")); }
      finally { restore.disabled = false; if (backup) backup.disabled = false; }
    });
    removeBackup?.addEventListener("click", async () => {
      removeBackup.disabled = true;
      try { await deleteBackup(); }
      catch (error) { setStatus("No se pudo eliminar la copia: " + (error?.message || "error desconocido")); }
      finally { removeBackup.disabled = false; }
    });
    disconnect?.addEventListener("click", async () => {
      disconnect.disabled = true;
      try { await disconnectGoogle(); }
      catch (error) { setStatus(error?.message || "No se pudo desconectar Google Drive."); }
      finally { disconnect.disabled = false; }
    });
  }

  window.klkDriveMediaOverrides = readOverrides();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
})();
