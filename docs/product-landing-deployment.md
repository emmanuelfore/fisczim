# Payroll and Bus Ticketing landing pages

The public pages share `ProductLanding.tsx` with separate product content, visual themes and interactive illustrative previews. They can be built independently of the authenticated application. Existing module permissions and company setup are unchanged.

## Verify and build

```bash
npx vitest run client/src/lib/product-landing.test.ts
npx vite build --config vite.products.config.ts
```

Preview with `npx vite --config vite.products.config.ts`, then visit `/product-pages/payroll.html` and `/product-pages/busticketing.html` on its local URL.

The output is `dist-products/`. Upload it into a new release directory on the VPS, for example `/var/www/fiscalstack-product-pages/releases/<release>/`. Preserve older releases for rollback. Point `/var/www/fiscalstack-product-pages/current` at the tested release.

## Nginx routing

Back up both existing subdomain configurations first. Inside each HTTPS server block, replace its exact-root `return 302` location with the corresponding block below. Keep the existing certificate and `location /` reverse proxy; HTTP must continue redirecting to HTTPS.

Payroll:

```nginx
location = / {
    root /var/www/fiscalstack-product-pages/current;
    try_files /payroll.html =404;
    default_type text/html;
    add_header Cache-Control "no-cache";
}
```

Bus ticketing:

```nginx
location = / {
    root /var/www/fiscalstack-product-pages/current;
    try_files /busticketing.html =404;
    default_type text/html;
    add_header Cache-Control "no-cache";
}
```

Add this to both HTTPS server blocks:

```nginx
location ^~ /product-pages/ {
    alias /var/www/fiscalstack-product-pages/current/;
    add_header Cache-Control "public, max-age=3600";
}
```

Run `nginx -t` before `systemctl reload nginx`. Restore backed-up configuration if validation fails. The main site's root and all application routes remain on the existing app.

## API origins

The `server/index.ts` change adds the two exact HTTPS subdomains to the existing CORS allowlist. Apply these two lines to the latest VPS source, build the server with `npm run build:server` and restart only the `fiscalstack` PM2 process. Do not upload the entire local server file or unrelated uncommitted changes over the newer VPS checkout.

## Verification

- Both HTTPS roots return 200 with their respective HTML title and no module redirect.
- HTTP redirects to HTTPS, and certificates validate.
- Every `/product-pages/assets/` resource loads with the correct MIME type.
- Payroll tabs, bus route tabs, FAQs and mobile menu work at desktop and mobile widths.
- Sign-in links lead to `/hr/payroll` and `/bus/dashboard` respectively.
- Requests with each subdomain's Origin header pass the CORS allowlist.
- The main FiscalStack site and its existing hashed assets still load.

Sales links open a pre-addressed email to `info@fiscalstack.co.zw`; no contact form submission service is introduced. Preview names, amounts and journeys are illustrative and labelled as such.

## Synchronization status at preparation

The VPS ran `git pull --ff-only origin main` successfully and was at `92892fb9`. Local Git fetching was still transferring a large pack containing generated media. Preserve all current local work, including concurrent manufacturing changes, before merging remote main. Do not use a reset or blanket deployment of this working tree.

## Deployed release

Release: `/var/www/fiscalstack-product-pages/releases/20261212115707`. Backup: `/var/backups/fiscal-product-pages/20261212115707`.

The upstream server build failed because `server/storage.ts` imports the missing `isPosBankPayment` export. The working server bundle was preserved and its exact CORS origin array was extended with the two product domains, then checked with `node --check`. Matching source allowlist changes are saved on the VPS. Resolve the upstream accounting export error before the next full server rebuild.

## Product-specific authentication (prepared)

The standalone product build now also emits `payroll-auth.html` and `busticketing-auth.html`. Each uses the existing `AuthClient` for sign-in and registration, preserving token storage and API contracts. Sign-in navigates to the relevant protected module; normal company permissions remain enforced by the app. Password recovery uses the existing endpoints and checks unsuccessful HTTP responses.

For each product HTTPS server block, serve `/auth`, `/forgot-password` and `/reset-password` from its corresponding auth HTML file using exact locations and `Cache-Control: no-store`. Keep query strings intact for reset tokens. Example for Payroll:

```nginx
location = /auth {
    root /var/www/fiscalstack-product-pages/current;
    try_files /payroll-auth.html =404;
    add_header Cache-Control "no-store";
}
```

Repeat for the two recovery paths and use `busticketing-auth.html` on the Bus Ticketing host. Preserve the root landing mapping and `/product-pages/` asset alias. New releases should retain the previous release's hashed assets so already-open pages continue loading during the switch.

Also deploy `client/src/pages/auth.tsx` with `ProductAuth.tsx` and its CSS in the normal frontend build. This covers client-side redirects to `/auth` from protected pages, in addition to direct requests handled by Nginx. Build the frontend from the current VPS source into a staging directory, verify it, and retain existing hashed assets on publication. No server rebuild or auth-backend changes are needed for this update.

Local verification: product build, focused TypeScript check and 8 hostname tests. Browser preview confirms the Payroll sign-in and sign-up forms render with product branding. No real account was created or password changed during verification. Deployment remains pending authorization to use the saved VPS login.
