// The issuer's stable, opaque subject is different from an email. Scope its digest to this app and use.
export async function analyticsUserId(subject: string | undefined): Promise<string | null> {
  if (!subject || !/^\d{10,30}$/.test(subject)) return null;
  const bytes = new TextEncoder().encode('iqra:ga4:google-sub:v1:' + subject);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
