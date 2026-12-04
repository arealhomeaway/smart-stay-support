import { describe, expect, it } from 'bun:test';
import { TEAM_B_TICKET_TYPES, newTicketProblem, teamBTicketDue, teamBType } from '../team-b-new-ticket';
const now = new Date('2026-12-04T15:00:00Z'); // 9 AM Central
describe('Team B New ticket types', () => {
  it('lists the six types in spec order with standard as default', () => {
    expect(TEAM_B_TICKET_TYPES.map(t => t.label)).toEqual(['Maintenance: guest-impacting (heat, AC, leak, power)','Maintenance: standard','Pest control','Cleaning review','Inspection review','Lawn care review']);
    expect(teamBType('nope').key).toBe('standard');
  });
  it('guest-impacting is P1 due today and locked', () => {
    expect(teamBType('guest_impacting').priority).toBe('p1');
    expect(teamBTicketDue('guest_impacting', now)).toEqual({ dueOn:'2026-12-04', dueAt:null, locked:true });
  });
  it('cleaning review is P2 due today 4:00 PM Central and locked', () => {
    expect(teamBTicketDue('cleaning', now)).toEqual({ dueOn:'2026-12-04', dueAt:'2026-12-04T22:00:00.000Z', locked:true });
  });
  it('standard, pest and inspection are P2 due today and the team can change the date', () => {
    for (const k of ['standard','pest','inspection']) { expect(teamBType(k).priority).toBe('p2'); expect(teamBTicketDue(k, now)).toEqual({ dueOn:'2026-12-04', dueAt:null, locked:false }); }
  });
  it('lawn care review is P3 due in 7 days', () => {
    expect(teamBType('lawn').priority).toBe('p3');
    expect(teamBTicketDue('lawn', now).dueOn).toBe('2026-12-11');
  });
  it('requires a description and a vendor when sending a work order', () => {
    expect(newTicketProblem({ propertyId:'p', description:' ', sendWorkOrder:false, vendorId:'' })).toBe('Add a short description');
    expect(newTicketProblem({ propertyId:'p', description:'Leak', sendWorkOrder:true, vendorId:'' })).toBe('Choose a vendor for the work order');
    expect(newTicketProblem({ propertyId:'p', description:'Leak', sendWorkOrder:true, vendorId:'v', scheduledDate:'' })).toBe('Choose the date for this work before sending it to Breezeway.');
    expect(newTicketProblem({ propertyId:'p', description:'Leak', sendWorkOrder:true, vendorId:'v', scheduledDate:'2026-12-04' })).toBeNull();
    expect(newTicketProblem({ propertyId:'p', description:'Leak', sendWorkOrder:false, vendorId:'' })).toBeNull();
  });
});
