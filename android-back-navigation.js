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
    // Close the highest interactive layer first; use its own handler for cleanup.
    const clickVisible=(selector)=>{const el=document.querySelector(selector);if(!el||el.disabled||!el.getClientRects().length)return false;el.click();return true;};
    if(clickVisible("#klkStickerActions[open] [data-dismiss]"))return true;
    if(clickVisible("#klkStudio.open #klkClose"))return true;
    if(visible("klkProfileCrop")){clickVisible("#klkProfileCropCancel");return true;}
    if(clickVisible("#klkContactZoom.open button"))return true;
    if(clickVisible("#klkGallery.open #klkGalleryClose"))return true;
    if(clickVisible("#profilePhotoViewer #profilePhotoViewerClose"))return true;
    if(clickVisible("#klkStatusCamera.open .klkVideoReview:not([hidden]) [data-review='cancel']"))return true;
    if(clickVisible("#klkStatusCamera.open [data-cam='close']"))return true;
    if(clickVisible("#klkChatCamera #klkCameraClose"))return true;
    if(clickVisible("#klkFinalStatusReview:not([hidden]) #klkFinalStatusBack"))return true;
    if(clickVisible("#klkStatusEditor.open #klkEditClose"))return true;
    if(clickVisible("#roomMediaGallery:not([hidden]) #closeRoomMedia"))return true;
    if(clickVisible("#klkRoomMorePanel:not([hidden]) .klkRoomMenuSection:not([hidden]) .klkRoomMenuBack"))return true;
    if(visible("klkRoomMorePanel")&&clickVisible("#klkRoomMoreToggle"))return true;
    if(clickVisible("#klkMyStatuses[open] #klkMyStatusesBack"))return true;
    if(clickVisible("#klkStatusViewsSheet[open] #klkStatusViewsClose"))return true;
    if(clickVisible('#statusViewer .klkStoryMenuToggle[aria-expanded="true"]'))return true;
    if(visible("statusViewer")){document.getElementById("closeStatusViewer")?.click();return true;}
    if(clickVisible("#klkGroupModal:not([hidden]) #klkGroupBack"))return true;
    if(document.getElementById("stickersPanel")?.classList.contains("open")&&clickVisible("#stickersToggle"))return true;
    if(document.getElementById("attachmentPanel")?.classList.contains("open")&&clickVisible("#pickPhoto"))return true;
    if(clickVisible("#statusComposer:not([hidden]) #closeStatusComposer"))return true;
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
    if(visible("biometricLock")){app.minimizeApp?.().catch(()=>{});return;}
    const onceClose=document.querySelector(".klkOnceViewer > button");
    if(onceClose){onceClose.click();return;}
    if(visible("klkStatusPrivacy")){document.querySelector("#klkStatusPrivacy [data-privacy-close]")?.click();return;}
    if(visible("klkGroupInviteSheet")){document.getElementById("klkGroupInviteCancel")?.click();return;}
    if(visible("klkGroupOverlay")){window.klkMinimizeGroupCall?.();return;}
    const call=document.getElementById("callOverlay");
    if(call&&call.classList.contains("visible")&&!call.classList.contains("klkFloating")){
      // Keep calls alive; minimize a full-screen video call when supported.
      if(typeof window.klkMinimizeVideoCall==="function")window.klkMinimizeVideoCall();
      return;
    }

    // Group navigation must not depend on the arrow's CSS visibility or
    // on unrelated transient panels that may still be mounted.
    const groups=document.getElementById("klkGroupModal");
    if(groups&&!groups.hidden&&getComputedStyle(groups).display!=="none"){
      if(typeof window.klkGroupBack==="function"){window.klkGroupBack();return;}
      const back=document.getElementById("klkGroupBack");
      if(back){back.click();return;}
    }

    if(closeTransientLayer())return;
    if(visible("qrContactOverlay")){document.getElementById("qrContactClose")?.click();return;}
    if(visible("invitePanel")&&document.getElementById("invitePanel")?.dataset.returnToContacts==="true"){document.getElementById("closeInvitePanel")?.click();return;}
    if(document.getElementById("usersOverlay")?.classList.contains("open")){document.getElementById("closeUsersOverlay")?.click();return;}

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
