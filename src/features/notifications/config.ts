import {z} from "zod";

type Stored={enabled?:boolean;recipient?:string;lead_alerts?:boolean;follow_up_alerts?:boolean;agenda_alerts?:boolean};
type Env=Record<string,string|undefined>;
export type MailConfig={ready:true;key:string;from:string;recipient:string;leadAlerts:boolean;followUpAlerts:boolean;agendaAlerts:boolean}|{ready:false;missing:string[]};

/** Single answer to "can the system send mail, and if not, why?". Names what is missing, never its value. */
export function resolveMailConfig(stored:Stored|null|undefined,env:Env):MailConfig{
  // LEADS_NOTIFY_EMAIL is an explicit opt-in to lead alerts until a SUPERADMIN saves preferences; saved preferences always win.
  const settings:Stored=stored??{enabled:Boolean(env.LEADS_NOTIFY_EMAIL),lead_alerts:true};
  const recipient=settings.recipient||env.LEADS_NOTIFY_EMAIL;
  const missing:string[]=[];
  if(!env.RESEND_API_KEY)missing.push("RESEND_API_KEY");
  if(!env.RESEND_FROM_EMAIL)missing.push("RESEND_FROM_EMAIL");
  if(!z.email().safeParse(recipient).success)missing.push("correo interno receptor");
  if(!settings.enabled)missing.push("habilitar notificaciones por correo");
  if(missing.length)return {ready:false,missing};
  return {ready:true,key:env.RESEND_API_KEY!,from:env.RESEND_FROM_EMAIL!,recipient:recipient!,leadAlerts:settings.lead_alerts===true,followUpAlerts:settings.follow_up_alerts===true,agendaAlerts:settings.agenda_alerts===true};
}

/** Structured server log. Only ids, codes and counters: never names, addresses, message bodies or keys. */
export function logMail(event:string,data:Record<string,string|number|boolean|string[]|null|undefined>={}){
  console.error("mail",JSON.stringify({event,...data}));
}
