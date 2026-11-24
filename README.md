# ACPET website + admin panel

The website of the Ashoka Centre for a People-centric Energy Transition, with an admin panel for
editing every page, the menu, forms and media without code.

## Documentation (Word files in `docs/`)

| Document | For | Contents |
| --- | --- | --- |
| [ACPET-Staff-Guide.docx](docs/ACPET-Staff-Guide.docx) | Staff who edit the site | Every screen and setting of the admin panel, with screenshots |
| [ACPET-Deployment-Guide.docx](docs/ACPET-Deployment-Guide.docx) | Whoever runs the server | Putting the site on AWS or Google Cloud, HTTPS, email, backups, updates, rollback |
| [ACPET-Developer-Guide.docx](docs/ACPET-Developer-Guide.docx) | Web developers | How it is built, local setup, import options, features, security notes, design system |

## Quick start (on your own computer)

Node.js 22.5 or newer.

```bash
npm install
npm start        # http://localhost:3000  and  http://localhost:3000/admin
npm test
```

Content (database and pictures) is not in Git: unpack the content file
(`content-YYYY-MM-DD.tar.gz`) into this folder first, or run `npm run import` while the old
WordPress site is still online.
