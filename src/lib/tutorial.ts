export type AccountEntry = 'existing' | 'registered' | { googleStarted: number; googleFinished: number };
export type TourStep = 'lend' | 'borrow' | 'share' | 'chooseOwe' | 'review';
export type Tutorial = TourStep | 'done';

const basics: TourStep[] = ['lend', 'borrow'];
const sharing: TourStep[] = ['share', 'chooseOwe', 'review'];

export function tourPosition(step: TourStep): {
  index: number; count: number; previous?: TourStep; next: Tutorial;
} {
  const steps = basics.includes(step) ? basics : sharing;
  const index = steps.indexOf(step);
  return { index, count: steps.length, previous: steps[index - 1], next: steps[index + 1] ?? 'done' };
}

// One key for both audiences so a new account never gets the upgrade tip after its tour.
export const tutorialKey = (userId: string) => 'owe.tutorial.1.2.0.' + userId;

export function tutorialFor(entry: AccountEntry, createdAt: string, saved: string | null,
  version: string, canImport: boolean): Tutorial {
  if (saved === 'done' || saved === 'lend' || saved === 'borrow') return saved;
  if (entry === 'registered') return 'lend';
  // Google sign-up and returning sign-in share an endpoint. The profile supplies the creation time.
  if (typeof entry === 'object') {
    const created = Date.parse(createdAt);
    if (created >= entry.googleStarted - 5000 && created <= entry.googleFinished + 5000) return 'lend';
  }
  if (version !== '1.2.0' || !canImport) return 'done';
  return saved === 'chooseOwe' || saved === 'review' ? saved : 'share';
}
