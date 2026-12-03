# Editing the site with an access key

An access key lets Claude, or any script, edit the site through the same API the admin screens use. You don't need a password for it.

## Making a key (a person, in the admin)

1. Open **Users** → **Access keys**.
2. Give the key a name, such as "Claude on my laptop".
3. Choose what it can do:
   - **Drafts only** (recommended): changes wait as drafts until a person clicks Publish.
   - **Can also publish**: changes can go live straight away.
4. Choose how long it lasts: 30, 90 or 365 days.
5. Click **Make key** and copy the key straight away. It is shown only once.

To stop a key working, hover its row and click **Cancel key**. Removing a user also cancels all of that user's keys.

A key can never:
- manage users, keys, passwords or two-step sign-in
- change mail settings
- read visitors' form messages
- delete pages, media or forms (it can discard its own drafts)

Every change made with a key shows in drafts and History as `username (key: name)`.

## Using a key (Claude or a script)

Send the key on every request:

```
Authorization: Bearer acpet_…
```

The site address is the server's IP or domain, for example `http://3.109.13.127`. Requests with a key don't need the `X-Requested-With` header the admin sends.

### Check the key

To confirm the key works, request:

```
GET /api/me
```

The reply is `{ user: { username, key: { name, canPublish } } }`. If the key is wrong, expired or cancelled, `user` is `null`. Any other request with such a key gets `401`.

| Status | Meaning |
|---|---|
| 401 | The key is wrong, expired or cancelled |
| 403 | The key is not allowed to do that; the message says why |
| 429 | More than 300 requests in a minute |

### Pages

| Request | What it does |
|---|---|
| `GET /api/pages` | All pages: `id`, `slug`, `title`, `status` (`published` or `draft` = hidden), and who has an unpublished draft |
| `GET /api/pages/:id` | `{ page, globals }`. `page.blocks` is the live content and `page.draft` holds the unpublished changes, or `null`. |
| `PUT /api/pages/:id/draft` | Save changes as a draft. See the body below. |
| `DELETE /api/pages/:id/draft` | Discard the draft |
| `GET /api/page-templates` | The starting layouts for new pages |
| `POST /api/pages` | Make a new page, which starts hidden. Body: `{ title, slug, template }`, or `{ title, slug, from: <id of a page to copy> }` |
| `POST /api/pages/:id/publish` | Make the draft live and the page visible. Needs a "Can also publish" key. Body: `{ rev }` |

The body for saving a draft is `{ rev: page.draft_rev, page: { title?, slug?, blocks? } }`.
- Always send `rev`. If someone else saved in between, the reply is `409`. Read the page again, then reapply the change.
- `blocks` is the whole list: `[{ id, label, type, html }]`. Change only the blocks you mean to change and send the rest back as they are.
- Start from `page.draft.blocks` when there is a draft, otherwise from `page.blocks`.

### Menu and shared header and footer

| Request | What it does |
|---|---|
| `GET /api/menu` | `{ menu: { top, main, sticky }, draft_rev }`. `main` items have `label`, `href`, `links: [{ label, href, newTab }]` and more. |
| `PUT /api/menu` | `{ rev: draft_rev, menu }`. Send the whole menu back with your change; it is saved as a draft. |
| `GET /api/globals` | The live header, footer and head, plus any draft of them |
| `POST /api/globals/publish` | Make the header and footer draft live. Needs a "Can also publish" key. Body: `{ rev }` |

### Media

| Request | What it does |
|---|---|
| `GET /api/media?q=word&type=image` | Search the media library |
| `POST /api/media` | Upload files as multipart form data, in the field `files`. The reply lists each file's `url`. |

## Good practice for Claude

- Read before writing. Change only what was asked for, and keep the existing markup and classes.
- Use a drafts-only key. Then tell the person which pages have drafts, so they can review them in the admin and publish.
- Never put the key in a file inside this repository, in a commit or in a message to anyone else.
