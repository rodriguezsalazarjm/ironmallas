import "server-only";
import {requireAdmin} from "@/lib/auth";
/** `contactId` is always offered, even beyond the first 500 contacts: otherwise editing its record would lose the client. */
export async function appointmentOptions(contactId?:string) {
  const {db}=await requireAdmin();
  const columns="id,name,phone,address,commune,unit" as const;
  const [contacts,leads,profiles,own,ownLeads]=await Promise.all([
    db.from("contacts").select(columns).order("name").limit(500),
    db.from("leads").select("id,contact_id,service").order("created_at",{ascending:false}).limit(1000),
    db.from("profiles").select("id,full_name").eq("active",true).neq("role","INSTALADOR").order("full_name"),
    contactId?db.from("contacts").select(columns).eq("id",contactId):{data:[],error:null},
    contactId?db.from("leads").select("id,contact_id,service").eq("contact_id",contactId).order("created_at",{ascending:false}).limit(100):{data:[],error:null},
  ]);
  if(contacts.error || leads.error || profiles.error || own.error || ownLeads.error) throw new Error("No fue posible cargar los datos de agenda.");
  const merge=<T extends {id:string}>(first:T[],rest:T[])=>[...first,...rest.filter(r=>!first.some(f=>f.id===r.id))];
  return {contacts:merge(own.data,contacts.data),leads:merge(ownLeads.data,leads.data),profiles:profiles.data};
}
