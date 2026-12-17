// Preliminary offline QA configuration check. Does not build, deploy or prove isolation.
const PROD_FIREBASE="klk-familia",PROD_SUPABASE="nrnqzzhhvjramxkahkqs";
const QA_APP="com.klk.familia.qa";
export function validateQaConfig({capacitor,firebase,supabaseUrl,googleServices,officialUpdatesEnabled,backendVerified}={}){
 const issues=[];
 if(capacitor?.appId!==QA_APP||capacitor?.appName!=="KLK Familia Prueba"||capacitor?.server?.url)issues.push("qa-app-identity");
 const project=firebase?.projectId;
 if(typeof project!=="string"||!project||project===PROD_FIREBASE||!project.endsWith("-qa")||firebase.authDomain!==project+".firebaseapp.com"||![project+".firebasestorage.app",project+".appspot.com"].includes(firebase.storageBucket))issues.push("firebase-project");
 if(!firebase?.apiKey||!firebase?.appId||!firebase?.messagingSenderId)issues.push("firebase-config");
 if(googleServices?.project_info?.project_id!==project||!googleServices?.client?.some(c=>c.client_info?.android_client_info?.package_name===QA_APP))issues.push("android-google-services");
 let url;
 try{url=new URL(supabaseUrl);}catch{}
 if(!url||url.protocol!=="https:"||!/^([a-z0-9]{20})\.supabase\.co$/.test(url.hostname)||url.hostname===PROD_SUPABASE+".supabase.co"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash)issues.push("supabase-project");
 if(officialUpdatesEnabled!==false)issues.push("official-updates");
 if(backendVerified!==true)issues.push("backend-verification");
 return {configurationReady:issues.length===0,issues,releaseAuthorized:false};
}
