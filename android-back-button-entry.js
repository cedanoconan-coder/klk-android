import { App } from "@capacitor/app";

if (window.Capacitor?.getPlatform?.() === "android") {
  let handlingBack = false;

  App.addListener("backButton", ({ canGoBack } = {}) => {
    if (handlingBack) return;
    handlingBack = true;
    window.setTimeout(() => { handlingBack = false; }, 350);

    // Preserve special call handling, such as minimizing an active call.
    const nativeBack = new Event("backbutton", { cancelable: true });
    document.dispatchEvent(nativeBack);
    if (nativeBack.defaultPrevented) return;

    // Conversation and detail views register their own history state.
    if (history.state?.klkView || history.state?.klkPhotoViewer) {
      history.back();
      return;
    }

    const chat = document.getElementById("chat");
    if (chat?.classList.contains("room-open")) {
      document.getElementById("backToChats")?.click();
      return;
    }

    if (canGoBack) history.back();
    else void App.exitApp();
  }).catch(error => console.warn("No se pudo activar el botón Atrás de Android:", error));
}
