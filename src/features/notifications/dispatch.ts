import "server-only";
import {after} from "next/server";
import {Resend} from "resend";
import {z} from "zod";
import {createServiceClient} from "@/lib/supabase/service";
import {siteUrl} from "@/lib/site-url";
import type {Notification} from "@/lib/supabase/database.types";
import {dispatchAgendaNotices} from "./agenda";
import {logMail,resolveMailConfig} from "./config";
import {renderLeadEmail} from "./lead-email";
import {claimNotification,releaseFailure} from "./queue";
import {MAX_ATTEMPTS,providerVerdict} from "./queue-rules";

type Db=ReturnType<typeof createServiceClient>;
async function internalMessage(db:Db,n:Notification,origin:string):Promise<{subject:string;text:string;replyTo?:string}>{
  const leadId=(n.payload as {lead_id?:string}|null)?.lead_id;
  if(n.kind==="lead_created"&&leadId){
    const lead=await db.from("leads").select("id,service,message,source,contact_id").eq("id",leadId).maybeSingle();
    const contact=lead.data?await db.from("contacts").select("name,phone,email,commune").eq("id",lead.data.contact_id).maybeSingle():null;
    if(lead.data&&contact?.data)return {...renderLeadEmail({...lead.data,...contact.data},origin),replyTo:z.email().safeParse(contact.data.email).data};
  }
  return {subject:n.subject,text:n.body};
}

/** With `leadId` only that lead's alert is sent (right after it is saved); without it, the whole queue. */
export async function dispatchNotifications({leadId}:{leadId?:string}={}){
  const db=createServiceClient();const settings=await db.from("settings").select("value").eq("key","notifications").maybeSingle();
  if(settings.error)throw new Error("No se pudieron cargar las preferencias de correo.");
  const config=resolveMailConfig(settings.data?.value as Parameters<typeof resolveMailConfig>[0],process.env);
  if(!config.ready){logMail("not_configured",{missing:config.missing});return {configured:false,sent:0,failed:0,missing:config.missing};}
  const {recipient,from}=config;const origin=(process.env.AUTH_SITE_URL||siteUrl.origin).replace(/\/$/,"");
  if(config.followUpAlerts&&!leadId){
    const due=await db.from("tasks").select("id,title,due_at").eq("status","pending").lte("due_at",new Date().toISOString()).limit(100);
    if(due.error)throw new Error("No se pudieron preparar recordatorios.");
    for(const task of due.data){
      const dedupe=`task:${task.id}:${task.due_at}`;
      const existing=await db.from("notifications").select("id").eq("kind","task_due").contains("payload",{dedupe_key:dedupe}).limit(1);
      if(existing.error)throw new Error("No se pudieron revisar recordatorios.");
      if(!existing.data.length)await db.from("notifications").insert({kind:"task_due",recipient,subject:"Seguimiento pendiente · Iron Mallas",body:`Tarea pendiente: ${task.title}\nRevisa el panel administrativo.`,payload:{dedupe_key:dedupe,task_id:task.id}});
    }
  }
  const now=Date.now();const kinds=[...(config.leadAlerts?["lead_created"]:[]),...(config.followUpAlerts&&!leadId?["task_due"]:[])];
  let query=db.from("notifications").select("*").in("status",["pending","failed"]).in("kind",kinds).lt("attempts",MAX_ATTEMPTS).lte("send_after",new Date(now).toISOString());
  if(leadId)query=query.contains("payload",{lead_id:leadId});
  const pending=kinds.length?await query.order("send_after").limit(20):{data:[],error:null};
  if(pending.error)throw new Error("No se pudieron cargar las notificaciones.");
  const resend=new Resend(config.key);let sent=0;let failed=0;
  for(const message of pending.data){
    // Claim + lease: concurrent runs skip it; retries beyond the provider's idempotency window go to manual review.
    if(!await claimNotification(db,message,now))continue;
    const attempt=message.attempts+1;const mail=await internalMessage(db,message,origin);
    const {error}=await resend.emails.send({from,to:recipient,...mail},{idempotencyKey:`notification-${message.id}`}).catch(()=>({error:{name:"network_error"}}));
    const verdict=providerVerdict(error);
    if(verdict!=="ok"){failed++;logMail("rejected",{id:message.id,kind:message.kind,attempt,code:error?.name});await releaseFailure(db,message.id,attempt,`El proveedor rechazó o no respondió (${error?.name??"sin código"}); revisa remitente, dominio verificado y conectividad.`,verdict==="review");continue;}
    const stored=await db.from("notifications").update({status:"sent",sent_at:new Date().toISOString(),last_error:null,recipient}).eq("id",message.id);
    // Accepted by the provider: never mark as failed (a retry would hit the idempotency key). Leave it leased and flagged.
    if(stored.error){failed++;logMail("sent_not_recorded",{id:message.id});await db.from("notifications").update({attempts:MAX_ATTEMPTS,last_error:"Proveedor aceptó; no se pudo confirmar el estado local. Revisar antes de reintentar."}).eq("id",message.id);continue;}
    sent++;
  }
  if(config.agendaAlerts&&!leadId){
    const agenda=await db.from("settings").select("value").eq("key","agenda").maybeSingle();
    // Por defecto Cal.com envía su propia confirmación de reserva al cliente: no se duplica.
    const calSends=(agenda.data?.value as {client_emails_for_cal?:boolean}|undefined)?.client_emails_for_cal!==true;
    const result=await dispatchAgendaNotices(db,resend,from,recipient,{origin,calSendsClientConfirmation:calSends});
    sent+=result.sent;failed+=result.failed;
  }
  return {configured:true,sent,failed,missing:[] as string[]};
}

/** Sends the internal alert after the response. The lead is already stored: a mail failure only leaves the notice queued. */
export function notifyLeadAfterResponse(leadId:string){
  after(async()=>{try{await dispatchNotifications({leadId});}catch(error){logMail("dispatch_failed",{lead:leadId,reason:error instanceof Error?error.message:"unknown"});}});
}
