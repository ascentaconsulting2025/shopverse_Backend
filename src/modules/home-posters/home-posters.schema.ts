import { z } from 'zod';

export const MAX_POSTERS = 8;

// Links stay on this site ("/shop-name") or use https. "//host" and "/\host" would leave it.
export const isPosterLink = (value: string) => {
  if (!value) return true;
  if (/[\s\\]/.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};
const date = z.string().datetime({ offset: true }).nullable();

export const posterSchema = z.object({
  imageUrl: z.string().trim().max(1000).regex(/^https:\/\/res\.cloudinary\.com\//, 'Upload a poster image'),
  title: z.string().trim().max(60),
  subtitle: z.string().trim().max(90),
  altText: z.string().trim().max(160),
  linkUrl: z.string().trim().max(500).refine(isPosterLink, 'Enter a link that starts with / or https://'),
  isAd: z.boolean(),
  isActive: z.boolean(),
  startsAt: date,
  endsAt: date,
}).strict().refine(
  poster => !poster.startsAt || !poster.endsAt || Date.parse(poster.endsAt) > Date.parse(poster.startsAt),
  'The end date must be after the start date',
);
export const orderSchema = z.object({ ids: z.array(z.string().uuid()).max(MAX_POSTERS) }).strict();

export const toRow = (poster: z.infer<typeof posterSchema>) => ({
  image_url: poster.imageUrl, title: poster.title, subtitle: poster.subtitle, alt_text: poster.altText,
  link_url: poster.linkUrl, is_ad: poster.isAd, is_active: poster.isActive,
  starts_at: poster.startsAt, ends_at: poster.endsAt,
});
export const toPublicPoster = (row: any) => ({
  id: row.id, imageUrl: row.image_url, title: row.title, subtitle: row.subtitle,
  altText: row.alt_text, linkUrl: row.link_url, isAd: row.is_ad,
});
export const toAdminPoster = (row: any) => ({
  ...toPublicPoster(row), position: row.position, isActive: row.is_active, startsAt: row.starts_at, endsAt: row.ends_at,
});
export const isLive = (row: any, now = Date.now()) => row.is_active === true
  && (!row.starts_at || Date.parse(row.starts_at) <= now)
  && (!row.ends_at || Date.parse(row.ends_at) > now);
