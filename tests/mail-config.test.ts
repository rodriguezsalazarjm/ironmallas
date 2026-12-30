import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveMailConfig} from "../src/features/notifications/config";
import {renderLeadEmail} from "../src/features/notifications/lead-email";
const env={RESEND_API_KEY:"synthetic",RESEND_FROM_EMAIL:"avisos@example.invalid",LEADS_NOTIFY_EMAIL:"interno@example.invalid"};
test("mail configuration names what is missing and never its value",()=>{
  const none=resolveMailConfig(null,{});assert.equal(none.ready,false);
  assert.deepEqual(!none.ready&&none.missing,["RESEND_API_KEY","RESEND_FROM_EMAIL","correo interno receptor","habilitar notificaciones por correo"]);
  const partial=resolveMailConfig(null,{...env,RESEND_FROM_EMAIL:""});assert.ok(!JSON.stringify(partial).includes("synthetic"));
});
test("lead alerts work with environment only; saved preferences win",()=>{
  const byEnv=resolveMailConfig(null,env);assert.ok(byEnv.ready&&byEnv.leadAlerts&&!byEnv.agendaAlerts&&byEnv.recipient==="interno@example.invalid");
  assert.equal(resolveMailConfig({enabled:false,lead_alerts:true},env).ready,false);
  const saved=resolveMailConfig({enabled:true,recipient:"otro@example.invalid",lead_alerts:false},env);assert.ok(saved.ready&&!saved.leadAlerts&&saved.recipient==="otro@example.invalid");
});
test("lead alert carries the contact data and keeps the subject in one line",()=>{
  const mail=renderLeadEmail({id:"x",service:"Mallas",message:"Hola",source:"WEB",name:"Ana\r\nBcc: a@b.cl",phone:"56912345678",email:null,commune:"Ñuñoa"},"https://ironmallas.cl");
  assert.doesNotMatch(mail.subject,/[\r\n]/);assert.match(mail.text,/56912345678/);assert.match(mail.text,/https:\/\/ironmallas\.cl\/admin\/leads\/x/);
});
