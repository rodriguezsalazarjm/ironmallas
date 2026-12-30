import Link from "next/link";
import {z} from "zod";
import {requireAdmin} from "@/lib/auth";
import {siteContent} from "@/content/site";
import {ManualLeadForm} from "@/features/crm/forms";
import {PageHeading,Panel,secondaryClass} from "@/features/crm/ui";
export default async function NewLeadPage({searchParams}:PageProps<"/admin/leads/nuevo">){
  const {db}=await requireAdmin(); const contactId=z.uuid().safeParse((await searchParams).contact).data;
  const [contacts,profiles,own]=await Promise.all([db.from("contacts").select("id,name,phone,consent").order("name").limit(500),db.from("profiles").select("id,full_name").eq("active",true).neq("role","INSTALADOR").order("full_name"),contactId?db.from("contacts").select("id,name,phone,consent").eq("id",contactId):{data:[],error:null}]);
  if(contacts.error || profiles.error || own.error) throw new Error("No se pudo cargar el formulario.");
  return <><PageHeading title="Nueva oportunidad" description="Asocia la solicitud a un contacto existente para conservar su historial."><Link className={secondaryClass} href="/admin/clientes/nuevo">Nuevo contacto</Link></PageHeading><Panel title="Solicitud"><ManualLeadForm contacts={[...own.data,...contacts.data.filter(c=>c.id!==contactId)]} profiles={profiles.data} services={siteContent.quoteForm.serviceOptions} contactId={contactId}/></Panel></>;
}
