# Staybook

Static site in `public/`, serverless API in `api/`, data in Redis. Hosted on Vercel.

## Deploy
1. Push the contents of this folder to a GitHub repo (`package.json`, `public/` and `api/` at the repo root).
2. Vercel → Add New → Project → import the repo. Framework preset: **Other**. Leave the build settings as they are.
3. In the project, open **Storage** → add a Redis database from the Marketplace (Redis Cloud or Upstash) and connect it to the project.
4. Settings → Environment Variables: check that `REDIS_URL` exists (if the integration used another name, add `REDIS_URL` with the `redis://` or `rediss://` connection string, not the https REST URL). Add `ADMIN_ID` and `ADMIN_PASSWORD`.
5. Redeploy, then open `/admin` and sign in with `ADMIN_ID` and `ADMIN_PASSWORD`.

## Admin panel (`/admin`)
Everything on the site can be edited here, no code changes or redeploys needed:

| Section | What you can change |
|---|---|
| Overview | Live counts, upcoming arrivals, new enquiries |
| Hotels & rooms | Add / edit / reorder / unpublish / delete hotels; name, city, type, rating, about, amenities, WhatsApp number, **photos** (up to 6), room types with prices, sizes, guests and how many rooms you have |
| Page text | Hero heading and highlights, enquiry pop-up (text, delay, on/off), footer, brand name, currency symbol, service-fee %, browser title and description |
| WhatsApp & social | Main WhatsApp number and first message, Facebook / Instagram / YouTube links (clear one to hide its icon) |
| Bookings / Enquiries / WhatsApp clicks | Search, filter, change status, download CSV |

Notes:
- The sample hotels in `api/_hotels.js` are only the starting point. Your first save in **Hotels & rooms** copies them into Redis, and from then on Redis is the source of truth (`_hotels.js` is ignored).
- A room type that exists can be **hidden** but not deleted or reordered: bookings refer to rooms by position. A hotel that has bookings can be unpublished but not deleted.
- Two people editing at once: the second save is refused with a "reload" message instead of silently overwriting the first.
- Photos are resized in the browser (max 1400 px) and stored in Redis, roughly 100–300 KB each. Keep an eye on your Redis plan's memory limit if you upload many.
- Page text and the title/description are applied by the page's JavaScript. Visitors see them, but search engines may keep showing the original title for a while.

## API
| Route | Public | Admin (`x-admin-key` header) |
|---|---|---|
| `/api/hotels` | GET (published hotels + availability) | |
| `/api/catalog` | | GET, PUT (save hotel / reorder), DELETE |
| `/api/images` | GET `?id=` | POST (upload), DELETE |
| `/api/bookings` | POST | GET, PATCH status |
| `/api/enquiries` | POST | GET, PATCH status |
| `/api/leads` | POST | GET |
| `/api/settings` | GET | PUT (page text, WhatsApp, social) |

## Good to know
- `public/js/data.js` holds the built-in default text and an offline fallback; it's used when the API can't be reached and for blank fields.
- Cancelling a booking in `/admin` frees its dates.
- Turn on persistence (and no eviction) in your Redis provider, and check your plan's backup options: this is your only copy of the bookings, hotels and photos.

## Before launch
- Set real WhatsApp numbers and social links in `/admin` → WhatsApp & social.
- Replace the sample hotels, prices, descriptions and photos in `/admin` → Hotels & rooms.
- No online payment and no confirmation emails: guests pay at the property, so verify bookings by phone or WhatsApp.

## Local development
Create `.env.local` with `REDIS_URL`, `ADMIN_ID` and `ADMIN_PASSWORD`, then `npm install && npx vercel dev`.
