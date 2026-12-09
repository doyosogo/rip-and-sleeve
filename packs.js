export const basePrice = 700;
export const priceStep = 70;

export function priceFor(set, currentYear = new Date().getFullYear()) {
  return basePrice + Math.max(0, currentYear - set.year) * priceStep;
}

export function packSize(set) {
  return set.packSize ?? Number(set.profile.match(/\d+$/)?.[0] ?? 10);
}

export function hasBonusEnergy(set) {
  return ['legacy10', 'modern10', 'paldean10', 'zenith10', 'anniversary5'].includes(set.profile);
}
