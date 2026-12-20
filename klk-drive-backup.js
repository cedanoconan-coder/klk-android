/* Configuración de Google Drive para recuperar claves cifradas. No respalda preferencias. */
(()=>{
 const input=document.getElementById("klkDriveClientId");if(!input)return;
 try{input.value=localStorage.getItem("klk-google-oauth-client-id")||"";}catch(_){}
 input.addEventListener("change",()=>{try{localStorage.setItem("klk-google-oauth-client-id",input.value.trim());}catch(_){}});
})();
