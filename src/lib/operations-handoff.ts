/** Payload for the canonical shift transaction; the server rechecks the schedule. */
export function immediateHandoffItem(ticketId: string, receiverId: string | null, note = '') {
  if (!receiverId) throw new Error('Nobody else is on the schedule. Ask the Operations Supervisor.');
  if (note.trim().length > 2000) throw new Error('Keep the handoff note under 2000 characters.');
  return { ticket_id: ticketId, to_user: receiverId, to_role: null, immediate: true, note: note.trim() };
}
