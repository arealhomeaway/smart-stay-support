import { createFileRoute } from '@tanstack/react-router';
import { OperationsLeads } from '@/components/operations/OperationsLeads';
export const Route=createFileRoute('/_authenticated/leads/options-sent')({head:()=>({meta:[
 {title:'Leads · Options sent · Resolve'},{name:'description',content:'Home options already sent and the next follow-up.'},
 {property:'og:title',content:'Leads · Options sent · Resolve'},{property:'og:description',content:'Follow-up work for Team A email leads.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},
]}),component:()=> <OperationsLeads sent/>});
