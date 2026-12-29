import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../../config/supabaseClient';
import { asyncHandler } from '../../utils/asyncHandler';

const SITE = 'https://www.1identity.in';
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

/** A JPG on white in the wide shape chat apps show large. Other hosts are used as they are. */
export function previewImage(url: unknown): string {
  if (typeof url !== 'string' || !/^https:\/\//.test(url)) return '';
  return url.replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/,
    '$1c_pad,b_white,w_1200,h_630,f_jpg,q_auto/',
  );
}

export function previewPage(kind: 'product' | 'service', item: any | null): string {
  const seller = item?.seller?.name ? String(item.seller.name) : '';
  const price = item?.price != null && Number(item.price) > 0
    ? `₹${Number(item.price).toLocaleString('en-IN')}${kind === 'service' ? ' onwards' : ''}` : '';
  const title = item ? String(item.name) : '1Identity';
  const description = item
    ? [price, seller && `From ${seller}`, 'on 1Identity'].filter(Boolean).join(' · ')
    : 'Shop from local businesses on 1Identity.';
  const image = previewImage(item?.image) || previewImage(item?.seller?.logo) || `${SITE}/logo-512.webp`;
  const url = item
    ? `${SITE}/explore?explore=1${kind === 'service' ? '&kind=service' : ''}&product=${encodeURIComponent(item.id)}`
    : `${SITE}/marketplace`;
  const large = image.includes('w_1200,h_630');
  const meta = (name: string, content: string) => `<meta property="${name}" content="${escapeHtml(content)}">`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}"><link rel="canonical" href="${escapeHtml(url)}">
${meta('og:site_name', '1Identity')}
${meta('og:type', 'website')}
${meta('og:title', title)}
${meta('og:description', description)}
${meta('og:url', url)}
${meta('og:image', image)}
${large ? `${meta('og:image:type', 'image/jpeg')}\n${meta('og:image:width', '1200')}\n${meta('og:image:height', '630')}\n` : ''}${meta('og:image:alt', title)}
<meta name="twitter:card" content="summary_large_image">
</head><body><a href="${escapeHtml(url)}">${escapeHtml(title)}</a></body></html>`;
}

const router = Router();
// Chat apps cannot run the website, so vercel.json sends them here when a product link is shared.
router.get('/:kind/:id', asyncHandler(async (req, res) => {
  const kind = z.enum(['product', 'service']).parse(req.params.kind);
  const id = z.string().uuid().parse(req.params.id);
  // These views only contain published items from published shops.
  const { data, error } = await supabaseAdmin
    .from(kind === 'service' ? 'explore_services' : 'explore_products')
    .select('*').eq('id', id).maybeSingle();
  res.setHeader('Cache-Control', data && !error ? 'public, max-age=300' : 'no-store');
  res.type('html').send(previewPage(kind, error ? null : data));
}));
export default router;
