import {sourceLabel} from "@/features/leads/sources";
type LeadMail={id:string;service:string;message:string|null;source:string;name:string;phone:string|null;email:string|null;commune:string|null};
/** Internal alert for a new opportunity, built from the stored record when it is sent. */
export function renderLeadEmail(lead:LeadMail,origin:string){
  return {
    subject:`Nueva oportunidad · ${lead.name.replace(/[\r\n]+/g," ")}${lead.commune?` · ${lead.commune.replace(/[\r\n]+/g," ")}`:""}`,
    text:["Se registró una nueva oportunidad.","",`Nombre: ${lead.name}`,`Teléfono: ${lead.phone??"sin informar"}`,`Correo: ${lead.email??"sin informar"}`,`Comuna: ${lead.commune??"sin informar"}`,`Servicio: ${lead.service}`,`Origen: ${sourceLabel(lead.source)}`,...(lead.message?["","Mensaje:",lead.message]:[]),"",`Ficha (requiere inicio de sesión): ${origin}/admin/leads/${lead.id}`].join("\n"),
  };
}
