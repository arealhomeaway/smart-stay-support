import { createFileRoute } from '@tanstack/react-router';
import { OperationsLeads } from '@/components/operations/OperationsLeads';
export const Route=createFileRoute('/_authenticated/leads/')({head:()=>({meta:[
 {title:'Leads · New from email · Resolve'},{name:'description',content:'Email booking leads that need home options.'},
 {property:'og:title',content:'Leads · New from email · Resolve'},{property:'og:description',content:'New email leads for Team A.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},
]}),component:()=> <OperationsLeads/>});
