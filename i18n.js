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
    "El respaldo queda en la carpeta privada de KLK. Crea una clave de al menos 12 caracteres y guárdala: solo esa clave permite descifrar y restaurar los archivos. La copia es manual; restaurar medios requiere que el almacenamiento de KLK esté disponible.": ["The backup is stored in KLK’s private Drive folder. Create and keep a password of at least 12 characters; it is required to decrypt and restore the files. Backups are manual, and restoring media requires KLK storage to be available.", "La sauvegarde est conservée dans le dossier Drive privé de KLK. Créez et gardez un mot de passe d’au moins 12 caractères ; il est nécessaire pour déchiffrer et restaurer les fichiers. Les sauvegardes sont manuelles et la restauration nécessite que le stockage de KLK soit disponible."],
    "Compartir archivos": ["Share files", "Partager des fichiers"],
    "Compartir en klk": ["Share on klk", "Partager sur klk"],
    "Fotos y videos": ["Photos and videos", "Photos et vidéos"],
    "Música y audio": ["Music and audio", "Musique et audio"],
    "Seleccionar fotos o videos": ["Select photos or videos", "Sélectionner des photos ou vidéos"],
    "Tomar una foto o grabar un video": ["Take a photo or record a video", "Prendre une photo ou enregistrer une vidéo"],
    "Buscar emojis y stickers": ["Search emojis and stickers", "Rechercher des émojis et des autocollants"],
    "Tipo de contenido": ["Content type", "Type de contenu"],
    "Categorías de stickers": ["Sticker categories", "Catégories d’autocollants"],
    "Recientes": ["Recent", "Récents"],
    "Favoritos": ["Favorites", "Favoris"],
    "Caras": ["Faces", "Visages"],
    "Amor": ["Love", "Amour"],
    "Gestos": ["Gestures", "Gestes"],
    "Otros": ["Other", "Autres"],
    "Mi identidad KLK · invitación QR": ["My KLK identity · QR invitation", "Mon identité KLK · invitation QR"],
    "Tu identidad y tus conversaciones se conservan en la cuenta con la que ya iniciaste sesión. Para invitar a alguien, utiliza un código o QR de KLK. No necesitas SMS.": ["Your identity and conversations stay with the account you are signed in to. Invite someone with a KLK code or QR; no SMS is needed.", "Votre identité et vos conversations restent associées au compte utilisé. Invitez quelqu’un avec un code ou un QR KLK ; aucun SMS n’est nécessaire."],
    "Crear mi invitación QR": ["Create my QR invitation", "Créer mon invitation QR"],
    "Para recuperar el acceso, usa el correo y contraseña de tu cuenta actual. No cierres sesión hasta comprobar tu método de acceso.": ["To recover access, use your current account email and password. Do not sign out until you have confirmed your sign-in method.", "Pour récupérer l’accès, utilisez l’adresse e-mail et le mot de passe de votre compte actuel. Ne vous déconnectez pas avant d’avoir vérifié votre méthode de connexion."],
    "◷ Configurar mensajes temporales de este chat": ["◷ Set disappearing messages for this chat", "◷ Régler les messages éphémères de cette discussion"],
    "Notificaciones y sonidos": ["Notifications and sounds", "Notifications et sons"],
    "Vibración, tonos y avisos": ["Vibration, tones, and alerts", "Vibrations, sonneries et alertes"],
    "Vista previa de mensajes": ["Message previews", "Aperçu des messages"],
    "Sonidos de mensajes y llamadas": ["Message and call sounds", "Sons des messages et des appels"],
    "Tono de mensajes": ["Message tone", "Sonnerie des messages"],
    "Sonido de llamadas": ["Call sound", "Sonnerie des appels"],
    "Agregar sonido desde el teléfono": ["Add a sound from this phone", "Ajouter un son depuis ce téléphone"],
    "＋ Agregar": ["＋ Add", "＋ Ajouter"],
    "Mis sonidos agregados": ["My added sounds", "Mes sons ajoutés"],
    "Selecciona un sonido": ["Select a sound", "Sélectionnez un son"],
    "Probar sonido seleccionado": ["Preview selected sound", "Écouter le son sélectionné"],
    "▶ Escuchar": ["▶ Listen", "▶ Écouter"],
    "Eliminar sonido seleccionado": ["Delete selected sound", "Supprimer le son sélectionné"],
    "Puedes importar archivos de audio de hasta 8 MB. Los sonidos se guardan en este teléfono.": ["You can import audio files up to 8 MB. Sounds are saved on this phone.", "Vous pouvez importer des fichiers audio jusqu’à 8 Mo. Les sons sont enregistrés sur ce téléphone."],
    "Probar sonido de mensaje": ["Preview message sound", "Écouter la sonnerie des messages"],
    "Probar sonido de llamada": ["Preview call sound", "Écouter la sonnerie des appels"],
    "▶ Probar": ["▶ Test", "▶ Tester"],
    "Notificaciones del teléfono": ["Phone notifications", "Notifications du téléphone"],
    "Seguridad y cuenta": ["Security and account", "Sécurité et compte"],
    "Bloqueo del teléfono y sesión": ["Phone lock and session", "Verrouillage du téléphone et session"],
    "Seguridad de la cuenta": ["Account security", "Sécurité du compte"],
    "Huella digital / bloqueo del teléfono": ["Fingerprint / phone lock", "Empreinte digitale / verrouillage du téléphone"],
    "Usa la autenticación segura del dispositivo para bloquear el acceso local a Klk.": ["Use your device’s secure authentication to lock local access to Klk.", "Utilisez l’authentification sécurisée de votre appareil pour verrouiller l’accès local à Klk."],
    "Salir de Klk": ["Sign out of Klk", "Se déconnecter de Klk"],
    "Privacidad y datos": ["Privacy and data", "Confidentialité et données"],
    "Preferencias de conexión y mensajes": ["Connection and message preferences", "Préférences de connexion et de messages"],
    "Estas opciones se guardan en este teléfono. Todavía no modifican la privacidad visible para otros usuarios ni la sincronización de Firebase.": ["These options are saved on this phone. They do not yet change what other users can see or Firebase synchronization.", "Ces options sont enregistrées sur ce téléphone. Elles ne modifient pas encore les informations visibles par les autres utilisateurs ni la synchronisation Firebase."],
    "Mostrar última conexión (preferencia)": ["Show last seen (preference)", "Afficher la dernière présence (préférence)"],
    "Confirmaciones de lectura (preferencia)": ["Read receipts (preference)", "Confirmations de lecture (préférence)"],
    "Descarga automática de archivos (preferencia)": ["Automatic file downloads (preference)", "Téléchargement automatique des fichiers (préférence)"],
    "Fondo de esta conversación": ["Wallpaper for this conversation", "Fond de cette discussion"],
    "Elige un diseño. Solo cambiará esta conversación.": ["Choose a design. It will change only this conversation.", "Choisissez un motif. Il ne changera que cette discussion."],
    "Original": ["Original", "Original"],
    "Minimalista": ["Minimalist", "Minimaliste"],
    "Fotos y videos del chat": ["Chat photos and videos", "Photos et vidéos de la discussion"],
    "Selecciona uno o varios elementos para gestionarlos.": ["Select one or more items to manage them.", "Sélectionnez un ou plusieurs éléments à gérer."],
    "Cargando contenido...": ["Loading content…", "Chargement du contenu…"],
    "Reenviar": ["Forward", "Transférer"],
    "Descargar": ["Download", "Télécharger"],
    "Chat grupal desactivado": ["Group chat is disabled", "Discussion de groupe désactivée"],
    "Elige un miembro de la familia para abrir una conversación privada.": ["Choose a family member to open a private conversation.", "Choisissez un membre de la famille pour ouvrir une discussion privée."],
    "Emojis y stickers": ["Emojis and stickers", "Émojis et autocollants"],
    "Abrir emojis y stickers": ["Open emojis and stickers", "Ouvrir les émojis et autocollants"],
    "Abrir opciones para adjuntar": ["Open attachment options", "Ouvrir les options de pièce jointe"],
    "Abrir cámara para tomar una foto o grabar un video": ["Open camera to take a photo or record a video", "Ouvrir l’appareil photo pour prendre une photo ou enregistrer une vidéo"],
    "Enviar mensaje": ["Send message", "Envoyer le message"],
    "Mantén presionado para grabar una nota de voz": ["Press and hold to record a voice message", "Maintenez pour enregistrer un message vocal"],
    "Mantén presionado para grabar": ["Press and hold to record", "Maintenez pour enregistrer"],
    "Grabando nota de voz…": ["Recording voice message…", "Enregistrement du message vocal…"],
    "Enviar audio ➤": ["Send audio ➤", "Envoyer l’audio ➤"],
    "Seleccionar cualquier archivo": ["Select any file", "Sélectionner un fichier"],
    "Enviar audio": ["Send audio", "Envoyer l’audio"],
    "Klk está bloqueado": ["Klk is locked", "Klk est verrouillé"],
    "Confirma tu identidad con la huella, rostro o método seguro configurado en tu teléfono.": ["Confirm your identity with your fingerprint, face, or the secure method set up on your phone.", "Confirmez votre identité avec votre empreinte, votre visage ou la méthode sécurisée configurée sur votre téléphone."],
    "Desbloquear Klk": ["Unlock Klk", "Déverrouiller Klk"],
    "Ver estado": ["View status", "Voir le statut"],
    "Cerrar aviso": ["Close notice", "Fermer l’avis"],
    "KLK detectó un error que puede impedir el funcionamiento:": ["KLK detected an error that may prevent the app from working:", "KLK a détecté une erreur susceptible d’empêcher l’application de fonctionner :"],
    "La búsqueda y el envío de GIF se habilitarán al conectar un proveedor de GIF.": ["GIF search and sending will be available after connecting a GIF provider.", "La recherche et l’envoi de GIF seront disponibles après la connexion d’un fournisseur de GIF."],
    "Crea una clave de al menos 12 caracteres y guárdala: solo esa clave permite descifrar y restaurar los archivos.": ["Create and keep a password of at least 12 characters; it is required to decrypt and restore the files.", "Créez et gardez un mot de passe d’au moins 12 caractères ; il est nécessaire pour déchiffrer et restaurer les fichiers."],
    "Conectando con tu cuenta Google…": ["Connecting to your Google account…", "Connexion à votre compte Google…"],
    "No hay fotos, audios ni archivos activos para respaldar.": ["There are no active photos, audio files, or documents to back up.", "Aucune photo, aucun fichier audio ou document actif à sauvegarder."],
    "Cifrando y guardando archivos en Drive…": ["Encrypting and saving files to Drive…", "Chiffrement et enregistrement des fichiers dans Drive…"],
    "Google no autorizó el acceso a Drive.": ["Google did not authorize access to Drive.", "Google n’a pas autorisé l’accès à Drive."],
    "Este teléfono no permite cifrar la copia de seguridad.": ["This phone cannot encrypt the backup.", "Ce téléphone ne peut pas chiffrer la sauvegarde."],
    "Inicia sesión en KLK antes de respaldar tus archivos.": ["Sign in to KLK before backing up your files.", "Connectez-vous à KLK avant de sauvegarder vos fichiers."],
    "El respaldo de Google Drive solo está disponible en el APK Android actualizado.": ["Google Drive backup is available only in the updated Android APK.", "La sauvegarde Google Drive est disponible uniquement dans l’APK Android mis à jour."],
    "La clave debe tener al menos 12 caracteres.": ["The password must be at least 12 characters.", "Le mot de passe doit comporter au moins 12 caractères."],
    "Vuelve a escribir la clave de respaldo.": ["Re-enter the backup password.", "Saisissez à nouveau le mot de passe de sauvegarde."],
    "Las claves no coinciden.": ["The passwords do not match.", "Les mots de passe ne correspondent pas."],
    "Escribe la clave que usaste al crear la copia de Google Drive.": ["Enter the password you used to create the Google Drive backup.", "Saisissez le mot de passe utilisé pour créer la sauvegarde Google Drive."],
    "Crea una clave de respaldo de al menos 12 caracteres. Guárdala fuera del teléfono; KLK no puede recuperarla.": ["Create a backup password of at least 12 characters. Keep it somewhere outside this phone; KLK cannot recover it.", "Créez un mot de passe de sauvegarde d’au moins 12 caractères. Gardez-le ailleurs que sur ce téléphone ; KLK ne peut pas le récupérer."],
    "Buscando tu copia en Google Drive…": ["Looking for your backup in Google Drive…", "Recherche de votre sauvegarde dans Google Drive…"],
    "No encontré una copia de KLK en esta cuenta Google.": ["I could not find a KLK backup in this Google account.", "Aucune sauvegarde KLK n’a été trouvée dans ce compte Google."],
    "El índice de la copia no se puede leer.": ["The backup index cannot be read.", "Impossible de lire l’index de la sauvegarde."],
    "La copia pertenece a otra cuenta KLK o no tiene un formato compatible.": ["This backup belongs to another KLK account or uses an unsupported format.", "Cette sauvegarde appartient à un autre compte KLK ou son format n’est pas compatible."],
    "No se pudo descifrar la copia. Comprueba la clave de respaldo.": ["Could not decrypt the backup. Check the backup password.", "Impossible de déchiffrer la sauvegarde. Vérifiez le mot de passe."],
    "El contenido de la copia no corresponde a esta cuenta KLK.": ["The backup contents do not match this KLK account.", "Le contenu de la sauvegarde ne correspond pas à ce compte KLK."],
    "Eliminando la copia guardada en Google Drive…": ["Deleting the backup stored in Google Drive…", "Suppression de la sauvegarde stockée dans Google Drive…"],
    "Se eliminó la copia de KLK de Google Drive.": ["The KLK backup was deleted from Google Drive.", "La sauvegarde KLK a été supprimée de Google Drive."],
    "Se desconectó Google Drive de KLK. La copia guardada no se borró.": ["Google Drive was disconnected from KLK. The stored backup was not deleted.", "Google Drive a été déconnecté de KLK. La sauvegarde stockée n’a pas été supprimée."],
    "Google Drive no pudo devolver la dirección de carga reanudable.": ["Google Drive did not return the resumable upload address.", "Google Drive n’a pas renvoyé l’adresse de téléversement reprenable."],
    "No se pudo leer un adjunto de Supabase.": ["Could not read an attachment from Supabase.", "Impossible de lire une pièce jointe depuis Supabase."],
    "No se pudo preparar la restauración en Supabase.": ["Could not prepare the restore in Supabase.", "Impossible de préparer la restauration dans Supabase."],
    "¿Eliminar de forma permanente la copia cifrada de KLK de esta cuenta Google? Esta acción no borra tus chats ni los medios que sigan en KLK.": ["The encrypted KLK backup in this Google account will be permanently deleted. This does not delete your chats or media that remain in KLK.", "La sauvegarde chiffrée KLK de ce compte Google sera supprimée définitivement. Cette action ne supprime ni vos discussions ni les médias encore présents dans KLK."]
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
    return !!parent.closest("script,style,textarea,input,[contenteditable='true'],.msg,.chatRow,.conversationRow,.personRow,.statusCard,.statusItem,.profileUserName,.profileMood,.contactProfileHero,#profilePanelName,#contactProfileName,#myMoodLabel,#profileAccountEmail,#peopleList");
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
    document.title = language === "en" ? "KLK Familia - Family chat" : language === "fr" ? "KLK Familia - Discussions familiales" : "KLK Familia - Chat familiar";
  }

  window.klkTranslate = function (source) {
    const match = translations[String(source).trim()];
    if (!match) return String(source);
    return language === "es" ? String(source) : match[language === "en" ? 0 : 1];
  };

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
