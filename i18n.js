(() => {
  "use strict";

  const STORAGE_KEY = "klk-language";
  const translations = {
    "KLK Familia": ["KLK Familia", "KLK Familia"],
    "Bienvenido a klk": ["Welcome to klk", "Bienvenue sur klk"],
    "Entra o crea tu cuenta familiar.": ["Sign in or create your family account.", "Connectez-vous ou créez votre compte familial."],
    "Correo electrónico": ["Email address", "Adresse e-mail"],
    "Contraseña (mínimo 6 caracteres)": ["Password (at least 6 characters)", "Mot de passe (6 caractères minimum)"],
    "Iniciar sesión": ["Sign in", "Se connecter"],
    "Crear cuenta con invitación": ["Create account with an invitation", "Créer un compte avec une invitation"],
    "Ya confirmé mi correo · Activar invitación": ["I confirmed my email · Activate invitation", "J’ai confirmé mon e-mail · Activer l’invitation"],
    "Reenviar correo de confirmación": ["Resend confirmation email", "Renvoyer l’e-mail de confirmation"],
    "El registro está cerrado: necesitas un código de invitación de un miembro de klk.": ["Registration is invitation-only. Ask a KLK member for an invitation code.", "Les inscriptions se font sur invitation. Demandez un code à un membre de KLK."],
    "Olvidé mi contraseña": ["Forgot password", "Mot de passe oublié"],
    "Necesitas conexión a internet para iniciar sesión y enviar mensajes.": ["You need an internet connection to sign in and send messages.", "Une connexion Internet est nécessaire pour vous connecter et envoyer des messages."],
    "Conecta. Comparte. Dale 👍.": ["Connect. Share. Give a 👍.", "Connectez-vous. Partagez. Donnez un 👍."],
    "Chats": ["Chats", "Discussions"],
    "Llamadas": ["Calls", "Appels"],
    "Novedades": ["Updates", "Actualités"],
    "Herramientas": ["Tools", "Outils"],
    "Mi perfil": ["My profile", "Mon profil"],
    "Invitar a klk": ["Invite to klk", "Inviter sur klk"],
    "Cambiar foto de perfil": ["Change profile photo", "Changer la photo de profil"],
    "Cerrar sesión": ["Sign out", "Se déconnecter"],
    "Salir": ["Sign out", "Quitter"],
    "Ajustes": ["Settings", "Paramètres"],
    "Perfil": ["Profile", "Profil"],
    "Volver": ["Back", "Retour"],
    "Desconectado": ["Offline", "Hors ligne"],
    "Cuenta y ajustes": ["Account and settings", "Compte et paramètres"],
    "Consulta y modifica tu información": ["View and update your information", "Consultez et modifiez vos informations"],
    "Información de la cuenta": ["Account information", "Informations du compte"],
    "Correo de la cuenta": ["Account email", "E-mail du compte"],
    "Cargando...": ["Loading…", "Chargement…"],
    "EDITAR PERFIL": ["EDIT PROFILE", "MODIFIER LE PROFIL"],
    "Nombre": ["Name", "Nom"],
    "Tu nombre": ["Your name", "Votre nom"],
    "Info. / Acerca de": ["About", "À propos"],
    "¡Hola! Estoy usando klk.": ["Hi! I’m using klk.", "Salut ! J’utilise klk."],
    "Mostrar mi perfil en el directorio mundial": ["Show my profile in the global directory", "Afficher mon profil dans l’annuaire mondial"],
    "Guardar cambios": ["Save changes", "Enregistrer les modifications"],
    "Seguridad": ["Security", "Sécurité"],
    "Protege el acceso a tu cuenta.": ["Protect access to your account.", "Protégez l’accès à votre compte."],
    "Cambiar contraseña": ["Change password", "Changer le mot de passe"],
    "Recibirás un enlace seguro en tu correo": ["You’ll receive a secure link by email", "Vous recevrez un lien sécurisé par e-mail"],
    "Privacidad": ["Privacy", "Confidentialité"],
    "Ver información de privacidad": ["View privacy information", "Voir les informations de confidentialité"],
    "Consulta los controles disponibles": ["Review available controls", "Consultez les contrôles disponibles"],
    "Notificaciones y apariencia": ["Notifications and appearance", "Notifications et apparence"],
    "Personaliza sonidos, vibración, tema, tamaño y fondo.": ["Customize sounds, vibration, theme, text size, and wallpaper.", "Personnalisez les sons, les vibrations, le thème, la taille du texte et le fond."],
    "Abrir preferencias": ["Open preferences", "Ouvrir les préférences"],
    "Ver y modificar los ajustes de klk": ["View and change klk settings", "Afficher et modifier les paramètres de klk"],
    "Sesión": ["Session", "Session"],
    "Salir de esta cuenta en este teléfono": ["Sign out of this account on this phone", "Déconnecter ce compte de ce téléphone"],
    "Estado": ["Status", "Statut"],
    "Comparte cómo te sientes": ["Share how you feel", "Dites comment vous vous sentez"],
    "Buscar...": ["Search…", "Rechercher…"],
    "Chats privados": ["Private chats", "Discussions privées"],
    "Conversaciones privadas entre miembros de klk": ["Private conversations between klk members", "Conversations privées entre membres de klk"],
    "Cargando conversaciones...": ["Loading conversations…", "Chargement des conversations…"],
    "Todos mis contactos": ["All my contacts", "Tous mes contacts"],
    "Info. del contacto": ["Contact info", "Infos du contact"],
    "Contacto": ["Contact", "Contact"],
    "Mensaje": ["Message", "Message"],
    "Apariencia": ["Appearance", "Apparence"],
    "Tema, colores, texto y fondos": ["Theme, colors, text, and wallpapers", "Thème, couleurs, texte et fonds"],
    "Tamaño del texto": ["Text size", "Taille du texte"],
    "Pequeño": ["Small", "Petit"],
    "Normal": ["Normal", "Normal"],
    "Grande": ["Large", "Grand"],
    "Muy grande": ["Extra large", "Très grand"],
    "Extra grande": ["Extra large", "Très grand"],
    "Gigante": ["Huge", "Géant"],
    "Máximo": ["Maximum", "Maximum"],
    "Idioma de la aplicación": ["App language", "Langue de l’application"],
    "Español": ["Spanish", "Espagnol"],
    "Inglés": ["English", "Anglais"],
    "Francés": ["French", "Français"],
    "Tema de la aplicación": ["App theme", "Thème de l’application"],
    "Claro": ["Light", "Clair"],
    "Oscuro": ["Dark", "Sombre"],
    "Automático del teléfono": ["Use phone setting", "Selon le téléphone"],
    "Color principal": ["Accent color", "Couleur principale"],
    "Verde": ["Green", "Vert"],
    "Azul": ["Blue", "Bleu"],
    "Morado": ["Purple", "Violet"],
    "Rosa": ["Pink", "Rose"],
    "Naranja": ["Orange", "Orange"],
    "Espaciado": ["Spacing", "Espacement"],
    "Cómodo": ["Comfortable", "Confortable"],
    "Compacto": ["Compact", "Compact"],
    "Fondo de conversaciones": ["Chat wallpaper", "Fond des discussions"],
    "Puntos suaves": ["Soft dots", "Points discrets"],
    "Liso": ["Plain", "Uni"],
    "Degradado verde": ["Green gradient", "Dégradé vert"],
    "Azul cielo": ["Sky blue", "Bleu ciel"],
    "Atardecer": ["Sunset", "Coucher de soleil"],
    "Corazones": ["Hearts", "Cœurs"],
    "Naturaleza": ["Nature", "Nature"],
    "Noche": ["Night", "Nuit"],
    "Estilo de burbujas": ["Bubble style", "Style des bulles"],
    "Clásico": ["Classic", "Classique"],
    "Redondeado": ["Rounded", "Arrondi"],
    "Cuadrado": ["Square", "Carré"],
    "Color de mis mensajes": ["My message color", "Couleur de mes messages"],
    "Accesibilidad": ["Accessibility", "Accessibilité"],
    "Contraste y movimiento": ["Contrast and motion", "Contraste et mouvement"],
    "Contraste alto": ["High contrast", "Contraste élevé"],
    "Reducir animaciones": ["Reduce animations", "Réduire les animations"],
    "Fondo animado en los chats": ["Animated chat wallpaper", "Fond animé des discussions"],
    "Copia de ajustes": ["Settings backup", "Sauvegarde des paramètres"],
    "Guardar o restaurar preferencias": ["Save or restore preferences", "Sauvegarder ou restaurer les préférences"],
    "Exportar ajustes": ["Export settings", "Exporter les paramètres"],
    "Guardar copia": ["Save backup", "Enregistrer la sauvegarde"],
    "Importar ajustes": ["Import settings", "Importer les paramètres"],
    "Restaurar copia": ["Restore backup", "Restaurer la sauvegarde"],
    "Restablecer ajustes": ["Reset settings", "Réinitialiser les paramètres"],
    "Los cambios se guardan automáticamente en este teléfono.": ["Changes are saved automatically on this phone.", "Les modifications sont enregistrées automatiquement sur ce téléphone."],
    "Respaldar fotos, audios y archivos": ["Back up photos, audio, and files", "Sauvegarder les photos, audios et fichiers"],
    "Guardar en Drive": ["Back up to Drive", "Sauvegarder sur Drive"],
    "Recuperar medios del respaldo": ["Restore backed-up media", "Restaurer les médias sauvegardés"],
    "Restaurar medios": ["Restore media", "Restaurer les médias"],
    "Cuenta conectada": ["Connected account", "Compte connecté"],
    "Desconectar Drive": ["Disconnect Drive", "Déconnecter Drive"],
    "Eliminar el respaldo guardado": ["Delete stored backup", "Supprimer la sauvegarde stockée"],
    "Eliminar copia": ["Delete backup", "Supprimer la sauvegarde"],
    "Configuración": ["Settings", "Paramètres"],
    "Todo organizado para que encuentres rápido lo que necesitas.": ["Everything is organized so you can quickly find what you need.", "Tout est organisé pour vous aider à trouver rapidement ce dont vous avez besoin."],
    "Buscar conversaciones": ["Search conversations", "Rechercher des discussions"],
    "Seleccionar audio": ["Select audio", "Sélectionner un fichier audio"],
    "Escribe un mensaje...": ["Type a message…", "Écrivez un message…"],
    "Enviar": ["Send", "Envoyer"],
    "Adjuntar": ["Attach", "Joindre"],
    "Cámara": ["Camera", "Appareil photo"],
    "Galería": ["Gallery", "Galerie"],
    "Documento": ["Document", "Document"],
    "Ubicación": ["Location", "Localisation"],
    "Audio": ["Audio", "Audio"],
    "Cargando mensajes...": ["Loading messages…", "Chargement des messages…"],
    "Todavía no hay mensajes. ¡Envía el primero!": ["No messages yet. Send the first one!", "Aucun message. Envoyez le premier !"],
    "Bienvenido a klk": ["Welcome to klk", "Bienvenue sur klk"],
    "Inicia sesión para ver tus contactos.": ["Sign in to view your contacts.", "Connectez-vous pour voir vos contacts."],
    "Cargando tus contactos...": ["Loading your contacts…", "Chargement de vos contacts…"],
    "La copia es manual; restaurar medios requiere que el almacenamiento de KLK esté disponible.": ["Backups are manual; restoring media requires KLK storage to be available.", "Les sauvegardes sont manuelles ; la restauration nécessite que le stockage de KLK soit disponible."],
    "El respaldo queda en la carpeta privada de KLK. Crea una clave de al menos 12 caracteres y guárdala: solo esa clave permite descifrar y restaurar los archivos. La copia es manual; restaurar medios requiere que el almacenamiento de KLK esté disponible.": ["The backup is stored in KLK’s private Drive folder. Create and keep a password of at least 12 characters; it is required to decrypt and restore the files. Backups are manual, and restoring media requires KLK storage to be available.", "La sauvegarde est conservée dans le dossier Drive privé de KLK. Créez et gardez un mot de passe d’au moins 12 caractères ; il est nécessaire pour déchiffrer et restaurer les fichiers. Les sauvegardes sont manuelles et la restauration nécessite que le stockage de KLK soit disponible."]
  };

  let language = "es";
  const originalText = new WeakMap();
  const lastText = new WeakMap();
  const originalAttributes = new WeakMap();
  const lastAttributes = new WeakMap();

  function readLanguage() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return ["es", "en", "fr"].includes(stored) ? stored : "es";
    } catch {
      return "es";
    }
  }

  function skipped(node) {
    const parent = node.parentElement;
    if (!parent) return true;
    return !!parent.closest("script,style,textarea,input,[contenteditable='true'],.msg,.chatRow,.conversationRow,.personRow,.statusCard,.statusItem,#peopleList");
  }

  function translateText(node) {
    if (skipped(node)) return;
    const current = node.nodeValue;
    let source = originalText.get(node);
    if (source === undefined || (lastText.has(node) && current !== lastText.get(node))) {
      source = current;
      originalText.set(node, source);
    }
    const trimmed = source.trim();
    const match = translations[trimmed];
    let value = source;
    if (match) {
      const translated = language === "es" ? trimmed : match[language === "en" ? 0 : 1];
      value = source.replace(trimmed, translated);
    }
    if (current !== value) node.nodeValue = value;
    lastText.set(node, value);
  }

  function translateAttributes(element) {
    const attrs = ["placeholder", "aria-label", "title", "alt"];
    let originals = originalAttributes.get(element);
    let last = lastAttributes.get(element);
    if (!originals) { originals = {}; originalAttributes.set(element, originals); }
    if (!last) { last = {}; lastAttributes.set(element, last); }
    for (const attr of attrs) {
      if (!element.hasAttribute(attr)) continue;
      const current = element.getAttribute(attr);
      if (originals[attr] === undefined || (last[attr] !== undefined && current !== last[attr])) originals[attr] = current;
      const source = originals[attr];
      const match = translations[source.trim()];
      const translated = match ? (language === "es" ? source.trim() : match[language === "en" ? 0 : 1]) : source.trim();
      const value = source.replace(source.trim(), translated);
      if (current !== value) element.setAttribute(attr, value);
      last[attr] = value;
    }
  }

  function processTree(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { translateText(root); return; }
    if (root.nodeType === Node.ELEMENT_NODE) translateAttributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateText(node);
    if (root.querySelectorAll) root.querySelectorAll("[placeholder],[aria-label],[title],[alt]").forEach(translateAttributes);
  }

  function applyLanguage(nextLanguage) {
    language = ["es", "en", "fr"].includes(nextLanguage) ? nextLanguage : "es";
    document.documentElement.lang = language;
    try { localStorage.setItem(STORAGE_KEY, language); } catch {}
    const selector = document.getElementById("settingAppLanguage");
    if (selector) selector.value = language;
    processTree(document.body);
    if (language === "es") document.title = "KLK Familia";
    else if (language === "en") document.title = "KLK Familia";
    else document.title = "KLK Familia";
  }

  function init() {
    const selector = document.getElementById("settingAppLanguage");
    if (selector) selector.addEventListener("change", () => applyLanguage(selector.value));
    applyLanguage(readLanguage());
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "characterData") translateText(record.target);
        else if (record.type === "attributes") translateAttributes(record.target);
        else record.addedNodes.forEach(processTree);
      }
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["placeholder", "aria-label", "title", "alt"]
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
