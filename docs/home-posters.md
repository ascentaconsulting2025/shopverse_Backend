# Home page posters

Super admins can show up to eight tall posters (1080 × 1728) on the marketplace home page.

1. Back up the database, then run `migrations/038_home_posters.sql` once after migration 037. It adds the `home_posters` table and extends the image cleanup function so posters count as used images.
2. Deploy the backend, then the frontend. The home page shows no posters until one is added, and it keeps working if step 1 has not been run.
3. Manage posters at `/admin` → **Home posters**.

`GET /api/v1/home-posters` is public and returns only posters that are switched on and within their dates. Every other route needs a super admin session. Links must start with `/` or `https://`.

To undo: revert the frontend and backend first. The table can stay; dropping it would also need the migration 016 version of `claim_cloudinary_cleanup()`.
