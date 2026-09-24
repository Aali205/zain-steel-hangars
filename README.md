# Zain Steel website

Company website for Zain Steel with a built-in admin panel. English and Arabic (right-to-left), phone-friendly.

## Run it

```bash
npm install
npm start
```

Open http://localhost:3000. Admin panel: http://localhost:3000/admin

Admin password: on your own computer, a random password is created on first start and saved in `data/.admin-password` (never committed). On a live server, set your own; the site refuses to start in production without it:

```bash
NODE_ENV=production ADMIN_PASSWORD="choose-a-strong-password" PORT=3000 npm start
```

## What the owner can do in /admin

- **Products**: add, edit or delete products (English + Arabic name, description, photo).
- **Gallery projects**: add project photos to any gallery section (gates, roofs, doors, hangars…).
- **Gallery sections**: add new sections at any time, each with an icon.
- **Requests**: read quote requests and inquiries from the website, download attachments, reply by email or WhatsApp.
- **Contact details**: phone, WhatsApp, email, address, hours, map and social links. They update across the whole site.

## Pages

Home · About · Products · Services · Quality · Gallery · Contact. Add `?lang=ar` to any link to open it in Arabic.

## Where data lives

- `data/db.json`: all content and received requests. Created from `data/seed.json` on first start. **Back this file up.**
- `uploads/images/`: photos uploaded from the admin panel.
- `uploads/attachments/`: files customers attach to quote requests (only visible to the admin).

## Hosting

Any Node.js 18+ host works (a VPS, Render, Railway, etc.). Keep `data/` and `uploads/` on persistent storage and serve the site over HTTPS.
