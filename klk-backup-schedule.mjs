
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
