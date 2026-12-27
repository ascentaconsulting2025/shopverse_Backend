import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { authGuard } from '../../middlewares/authGuard';
import { publicRateLimiter } from '../../middlewares/rateLimiter';
import { supabaseAdmin as db } from '../../config/supabaseClient';
import { ApiError } from '../../utils/apiError';
import { apiSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { isLive, MAX_POSTERS, orderSchema, posterSchema, toAdminPoster, toPublicPoster, toRow } from './home-posters.schema';

const router = Router();
const TABLE = 'home_posters';
const setupMissing = (error: { code?: string }) => ['42P01', 'PGRST205', 'PGRST202'].includes(error.code || '');
const failure = (error: { code?: string; message?: string }, message: string) => {
  if (setupMissing(error)) return new ApiError('Posters are not set up yet. Run database step 038 first.', 409);
  if (/Image is being deleted/.test(error.message || '')) return new ApiError('This image is no longer available. Upload it again.', 409);
  return new ApiError(message, 503);
};
const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(result.error.issues[0]?.message || 'Invalid poster', 400);
  return result.data;
};
const superAdmin = (req: Request, _res: Response, next: NextFunction) =>
  next((req as any).isAdmin ? undefined : new ApiError('Super admin access required.', 403));

// Public: only posters that are switched on and within their dates.
router.get('/', asyncHandler(async (_req, res) => {
  const { data, error } = await db.from(TABLE).select('*').eq('is_active', true).order('position');
  // The home page works without posters, including before the table exists.
  if (error && !setupMissing(error)) throw failure(error, 'Unable to load posters.');
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(apiSuccess((data || []).filter(row => isLive(row)).map(toPublicPoster)));
}));

router.use(authGuard, superAdmin);
router.get('/manage', asyncHandler(async (_req, res) => {
  const { data, error } = await db.from(TABLE).select('*').order('position');
  if (error) throw failure(error, 'Unable to load posters.');
  res.json(apiSuccess((data || []).map(toAdminPoster)));
}));
router.post('/', publicRateLimiter, asyncHandler(async (req, res) => {
  const poster = parse(posterSchema, req.body);
  const current = await db.from(TABLE).select('position');
  if (current.error) throw failure(current.error, 'Unable to save the poster.');
  const taken = new Set((current.data || []).map(row => row.position));
  const position = Array.from({ length: MAX_POSTERS }, (_, index) => index + 1).find(place => !taken.has(place));
  if (!position) throw new ApiError(`All ${MAX_POSTERS} poster places are used. Delete or edit one first.`, 409);
  const { data, error } = await db.from(TABLE).insert({ ...toRow(poster), position, updated_by: (req as any).user.id }).select('*').single();
  if (error) throw error.code === '23505' ? new ApiError('Posters changed. Refresh and try again.', 409) : failure(error, 'Unable to save the poster.');
  res.status(201).json(apiSuccess(toAdminPoster(data)));
}));
router.put('/order', publicRateLimiter, asyncHandler(async (req, res) => {
  const { ids } = parse(orderSchema, req.body);
  const { error } = await db.rpc('reorder_home_posters', { p_ids: ids });
  if (error) throw error.code === 'P0001' ? new ApiError('Posters changed. Refresh and try again.', 409) : failure(error, 'Unable to save the order.');
  res.json(apiSuccess({ saved: true }));
}));
router.put('/:id', publicRateLimiter, asyncHandler(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id);
  const poster = parse(posterSchema, req.body);
  const { data, error } = await db.from(TABLE).update({ ...toRow(poster), updated_by: (req as any).user.id, updated_at: new Date().toISOString() }).eq('id', id).select('*').maybeSingle();
  if (error) throw failure(error, 'Unable to save the poster.');
  if (!data) throw new ApiError('This poster no longer exists.', 404);
  res.json(apiSuccess(toAdminPoster(data)));
}));
router.delete('/:id', publicRateLimiter, asyncHandler(async (req, res) => {
  const id = parse(z.string().uuid(), req.params.id);
  const { data, error } = await db.from(TABLE).delete().eq('id', id).select('id').maybeSingle();
  if (error) throw failure(error, 'Unable to delete the poster.');
  if (!data) throw new ApiError('This poster no longer exists.', 404);
  res.json(apiSuccess({ deleted: true }));
}));

export default router;
