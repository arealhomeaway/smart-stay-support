/** Required after-stay turnover block days, from the OwnerRez block SOP. 0 = none required. */
export function requiredTurnoverBlockDays(nights: number, hasPets: boolean, extending = false): 0 | 1 | 2 {
  if (extending || !Number.isFinite(nights)) return 0;
  if (nights >= 60) return 2;
  if (nights >= 21) return hasPets ? 2 : 1;
  if (nights >= 14 && hasPets) return 1;
  return 0;
}
