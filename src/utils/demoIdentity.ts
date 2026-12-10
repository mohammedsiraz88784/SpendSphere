/**
 * Identifies fictional SpendSphere demo accounts using the IANA-reserved
 * RFC 2606 `.example` domain (`@spendsphere.example`).
 *
 * IMPORTANT: This helper is strictly for clear UI labeling ("Demo" badge/notice)
 * and seed-script safety guards. It NEVER grants special permissions, bypasses
 * authentication, or alters Firestore Security Rules.
 */

export const DEMO_EMAIL_DOMAIN = '@spendsphere.example';

export const DEMO_GROUP_ID = 'demo_grp_sharma_family';

export const DEMO_ACCOUNT_ROLES = {
  owner: {
    defaultEmail: 'aarav.owner@spendsphere.example',
    displayName: 'Aarav Sharma (Demo)',
    householdName: 'Sharma Household (Demo)',
  },
  member: {
    defaultEmail: 'priya.member@spendsphere.example',
    displayName: 'Priya Sharma (Demo)',
    householdName: 'Sharma Household (Demo)',
  },
  viewer: {
    defaultEmail: 'vikram.viewer@spendsphere.example',
    displayName: 'Vikram Sharma (Demo)',
    householdName: 'Sharma Household (Demo)',
  },
} as const;

export function isDemoAccountEmail(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  return (
    normalized.length > DEMO_EMAIL_DOMAIN.length &&
    normalized.endsWith(DEMO_EMAIL_DOMAIN)
  );
}

/**
 * Strict seed-script safety guard: only fictional RFC 2606 `.example` emails
 * may ever be targeted by the automated demo seeder.
 */
export function assertSafeDemoEmail(email: string, label: string): string {
  const normalized = email.trim().toLowerCase();
  if (!isDemoAccountEmail(normalized)) {
    throw new Error(
      `Refusing to seed ${label} ("${email}"): demo accounts must use the fictional "${DEMO_EMAIL_DOMAIN}" domain so real user accounts can never be modified.`
    );
  }
  return normalized;
}
