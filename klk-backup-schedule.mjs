
export const frequencies=Object.freeze(["off","manual","day","week","month"]);
export function nextDue(last,frequency){
 if(!frequencies.includes(frequency)||(frequency==="off"||frequency==="manual"))return Infinity;
 if(!Number.isFinite(last)||last<=0)return 0;
 const d=new Date(last);
 if(frequency==="day")d.setDate(d.getDate()+1);
 else if(frequency==="week")d.setDate(d.getDate()+7);
 else{const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+1);const max=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,max));}
 return d.getTime();
}
export function due(last,frequency,now=Date.now()){return Number.isFinite(now)&&now>=nextDue(last,frequency);}

export function describeBackupOutcome(outcome) {
 if(!outcome)return "Cobertura no registrada";
 if(outcome.scope==="keys-only")return "Copia de claves (no incluye conversaciones)";
 const scope=outcome.backupMode==="incremental"?"Chats directos · copia incremental (solo este tramo)":outcome.scope==="direct-chats"?"Chats directos":"Chat seleccionado";
 return scope+": "+(outcome.partial?"copia parcial":"sin omisiones registradas")+" · "+outcome.messages+" mensajes, "+outcome.attachments+" adjuntos, "+outcome.omitted+" omitidos, "+outcome.failed+" no recuperables";
}


// Activation records are scoped to the current account and distinguish a schedule
// being configured from the first successful, verified copy under that configuration.
export const AUTO_BACKUP_FOLDER="klk-auto-downloads-v1";
export function backupActivationState(record,{loading=false,native=true,authorized=true}={}){
 if(loading)return {state:"pending",label:"Comprobando configuración…",detail:""};
 if(!record?.vault||!["manual","day","week","month"].includes(record.frequency))return {state:"inactive",label:"Copia de seguridad sin activar",detail:"Configura el respaldo una vez."};
 const automatic=record.frequency!=="manual";
 const interval={day:"Diaria",week:"Semanal",month:"Mensual"}[record.frequency];
 const configured=automatic?"Copias automáticas configuradas":"Respaldo manual configurado";
 const confirmed=automatic?"Copias automáticas activas":"Respaldo manual activo";
 const detail=automatic?interval+" · Con KLK abierta, desbloqueada y conectada.":"Se guarda cuando pulses Guardar copia ahora.";
 if(record.lastAttemptFailed)return {state:"pending",label:"Respaldo pendiente de revisión",detail:configured+". La última operación no se verificó."};
 if(!native&&!authorized)return {state:"pending",label:configured,detail:"Conecta Google Drive para continuar."};
 if(native&&record.folder!==AUTO_BACKUP_FOLDER)return {state:"pending",label:configured,detail:"La próxima copia usará Descargas / KLK Respaldos."};
 const verified=record.verifiedConfigId===record.id&&Boolean(record.id);
 if(!verified)return {state:"pending",label:configured,detail:"Primera copia con esta configuración pendiente de verificación. "+detail};
 return {state:"active",label:confirmed,detail};
}

// A local copy must never be interpreted as a cloud-confirmed copy.
export function cloudBackupState(record,{account="",loading=false,error=false}={}){
 if(loading)return {state:"pending",label:"Comprobando Google Drive…",detail:""};
 if(error)return {state:"pending",label:"Google Drive no comprobado",detail:"Vuelve a conectar o abre KLK de nuevo."};
 if(!account)return {state:"inactive",label:"Google Drive sin conectar",detail:"Conecta tu cuenta para guardar una copia fuera del teléfono."};
 const last=record?.lastCloud?.account===account?record.lastCloud:null;
 const previous=last?.at?" · Última sincronización: "+new Date(last.at).toLocaleString()+(last.sizeBytes>0?" · "+(last.sizeBytes/1048576).toLocaleString(undefined,{maximumFractionDigits:2})+" MB":""):"";
 if(!record?.vault)return {state:"pending",label:"Google Drive conectado",detail:account+" · Configura y guarda la primera copia."};
 const verified=record.lastOutcome?.cloud?.state==="verified"&&record.lastOutcome.cloud.account===account&&last?.configId===record.id&&record.verifiedConfigId===record.id&&!record.lastAttemptFailed;
 if(verified)return {state:"active",label:"Google Drive sincronizado",detail:account+previous};
 return {state:"pending",label:record.lastOutcome?.cloud?.state==="failed"?"Google Drive pendiente de revisión":"Google Drive conectado · copia pendiente",detail:account+previous+(record.lastOutcome?.cloud?.state==="failed"?" · La última sincronización no se confirmó.":" · Guarda una copia para confirmar.")};
}
