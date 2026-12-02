/* Android hardware back navigation for KLK. */
(function(){
  "use strict";
  const capacitor=window.Capacitor;
  if(!capacitor||typeof capacitor.isNativePlatform!=="function"||!capacitor.isNativePlatform())return;

  const app=(capacitor.Plugins&&capacitor.Plugins.App)
    ||(typeof capacitor.registerPlugin==="function"&&capacitor.registerPlugin("App"));
  if(!app||typeof app.addListener!=="function")return;

  // Keep a stable base entry so Back from the main screen minimizes KLK
  // instead of navigating out of the WebView and destroying the app view.
  try{
    if(!window.history.state||!window.history.state.klkView){
      window.history.replaceState({klkView:"home"},"",window.location.href);
    }
  }catch(error){console.warn("No se pudo inicializar el historial de Atrás:",error);}

  function visible(id){
    const element=document.getElementById(id);
    return !!element&&getComputedStyle(element).display!=="none"&&!element.hidden;
  }

  function closeTransientLayer(){
    if(visible("statusViewer")){document.getElementById("closeStatusViewer")?.click();return true;}
    if(visible("roomWallpaperPanel")){document.getElementById("closeRoomWallpapers")?.click();return true;}
    if(visible("disappearingPanel")){document.getElementById("closeDisappearing")?.click();return true;}
    return false;
  }

  function closeRouteLayer(){
    if(visible("settingsPanel")){document.getElementById("closeSettings")?.click();return true;}
    if(visible("contactProfilePanel")){
      document.getElementById("closeContactProfile")?.click();
      if(typeof window.closeContactProfile==="function")window.closeContactProfile();
      return true;
    }
    if(visible("homeProfilePanel")){
      document.getElementById("profileClose")?.click();
      if(typeof window.closeKlkProfilePanel==="function")window.closeKlkProfilePanel();
      return true;
    }
    return false;
  }

  app.addListener("backButton",({canGoBack}={})=>{
    const call=document.getElementById("callOverlay");
    if(call&&call.classList.contains("visible")&&!call.classList.contains("klkFloating")){
      // Keep calls alive; minimize a full-screen video call when supported.
      if(typeof window.klkMinimizeVideoCall==="function")window.klkMinimizeVideoCall();
      return;
    }

    if(closeTransientLayer())return;

    const state=window.history.state;
    if(state&&state.klkView&&state.klkView!=="home"){
      window.history.back();
      return;
    }

    if(closeRouteLayer())return;

    const chat=document.getElementById("chat");
    if(chat&&chat.classList.contains("room-open")){
      document.getElementById("backToChats")?.click();
      return;
    }

    if(canGoBack){
      window.history.back();
      return;
    }

    if(typeof app.minimizeApp==="function"){
      app.minimizeApp().catch(error=>console.warn("No se pudo minimizar klk:",error));
    }
  }).catch(error=>console.warn("No se pudo activar el botón Atrás de Android:",error));
})();
