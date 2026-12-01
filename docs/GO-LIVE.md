# Going live: step by step

This takes the site from your computer to acpet.ashoka.edu.in, **keeping everything as it is now**: every page (including Climate Corps), every picture and file, the menu, and the admin accounts (`admin`, `support`) with their current passwords.

The full reference is the Deployment guide (`docs/ACPET-Deployment-Guide.docx`). This page is the short path for the first launch. The steps below are for AWS; for Google Cloud only step 1 differs (see the guide, section 1).

**Allow about 2 hours**, plus waiting time for the university's IT team (DNS).

---

## Everything comes from GitHub

The repository holds the code **and** the site's content: every page (including Climate Corps and Events), the menu, the pictures, documents, videos and theme, and the admin accounts. On the first start the site puts the content in place by itself (`seed/`, see `src/seed.js`). Nothing has to be copied by hand.

* The starter database is only used when the server has no database yet. Later code updates never overwrite what staff edit in the admin.
* Content edited on the local copy after the last push is not included. To include it, run `npm run seed:update`, then commit and push, **before** the first start on the server.
* The repository contains the admin accounts, so keep it **private** and give access only to people who deploy the site.

---

## Step 1: create the server (20 minutes)

In AWS, go to **EC2 → Launch instance**:

* **Name:** `acpet-website`. **Image:** Ubuntu Server 24.04 LTS. **Type:** `t3.small`.
* **Key pair:** create one and download the `.pem` file. Keep it safe: it is the only way in.
* **Security group:**
  * SSH (22) from *My IP*;
  * HTTP (80) and HTTPS (443) from *Anywhere*.
* **Storage:** 30 GB, gp3.

After the launch:

* Go to **EC2 → Elastic IPs → Allocate**, then **Associate** it with the instance. Write down this IP; it is `SERVER_IP` below.
* Recommended: in **Data Lifecycle Manager**, set up daily snapshots of the disk, kept for 7 days.

---

## Step 2: get the code onto the server (10 minutes)

The repository is private, so the server needs read access first. From your computer:

```powershell
ssh -i acpet.pem ubuntu@SERVER_IP
```

On the server:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Copy the line it prints. On GitHub, go to the repository's **Settings → Deploy keys → Add deploy key**, paste the line and leave "Allow write access" **unticked**.

Then, on the server:

```bash
sudo mkdir -p /srv/acpet && sudo chown $USER /srv/acpet
git clone git@github.com:richieaj/acpet_website.git /srv/acpet
cd /srv/acpet
sudo bash deploy/setup-server.sh
exit
```

`setup-server.sh` installs Docker, sets up the nightly database backup and creates `.env`. The `exit` matters: sign out and back in so Docker works without `sudo`.

---

## Step 3: check the settings (2 minutes)

`setup-server.sh` already created `.env` with working values. The only thing to look at:

```bash
cd /srv/acpet
nano .env
```

| Setting | Value |
|---|---|
| `SITE_DOMAIN` | for testing first: a temporary name such as `new.acpet.ashoka.edu.in` (see step 5). On launch day: `acpet.ashoka.edu.in` (the default) |

Save with **Ctrl+O, Enter**, then exit with **Ctrl+X**. `SESSION_SECRET` can stay empty: on the first start the site makes its own key and keeps it in `data/.session-secret`. Keep a copy of that file with your backups.

---

## Step 4: start the site (5 minutes)

```bash
docker compose up -d --build         # the first start also unpacks the content (a minute or two)
docker compose ps                      # wait until "app" says (healthy), about 30 seconds
docker compose exec app npm run check-media
```

`check-media` should say every media file is present. Anything missing is listed by name.

---

## Step 5: test before switching over (30 minutes)

acpet.ashoka.edu.in still shows the old WordPress site, and it should stay that way until the new one is checked.

1. Ask IT for a temporary DNS record: **`new.acpet.ashoka.edu.in` → A → `SERVER_IP`**.
   * The domain is behind Cloudflare. Ask for this record to be **"DNS only" (grey cloud)** while testing.
2. Once it resolves (`nslookup new.acpet.ashoka.edu.in` shows `SERVER_IP`), open `https://new.acpet.ashoka.edu.in`. The HTTPS certificate is created automatically on the first visit, which can take a minute.
3. Check:
   * [ ] The home page, the menu, and every dropdown.
   * [ ] Climate Corps and its three sub-pages, including the section bar between them.
   * [ ] A page with a PDF and a page with a video.
   * [ ] `/admin`: log in as `admin` and as `support`.
   * [ ] In the admin, upload a picture to the Media library, then delete it.
   * [ ] Send the contact form; it appears under **Messages**.
   * [ ] On a phone: home page, menu, Climate Corps.

---

## Step 6: launch: switch the real address (15 minutes plus IT)

1. On the server, change the address and restart:

   ```bash
   cd /srv/acpet
   nano .env                        # SITE_DOMAIN=acpet.ashoka.edu.in
   docker compose up -d
   ```

2. Ask IT to change **`acpet.ashoka.edu.in` → A → `SERVER_IP`** (replacing the WordPress server).

   The domain is on Cloudflare. Ask for the record to be **"DNS only" (grey cloud)**. The server already does HTTPS itself (Caddy), and the setup assumes nothing else sits in front.

   With the orange cloud (Cloudflare proxy), two things go wrong:
   * Unless Cloudflare SSL/TLS is set to **Full (strict)**, the site loops between http and https.
   * The login protection sees every visitor as Cloudflare. A few wrong passwords from anyone could then lock everyone out of the admin for a while.

   If IT insists on the orange cloud, tell the developer first: Caddy needs a setting for it.

3. Open `https://acpet.ashoka.edu.in` and repeat the checks from step 5. Watch the certificate being created with `docker compose logs -f caddy` (Ctrl+C to stop watching).

4. Keep the old WordPress server running for **two weeks**, untouched, in case anything needs to be copied over. Then switch it off.

---

## Step 7: right after launch (30 minutes)

* [ ] **Change the `support` password.** It was shared in a chat. Go to admin → Users.
* [ ] Turn on **two-step sign-in** for `admin`, in admin → Users.
* [ ] Save a copy of `.env` and `data/.session-secret` in a password manager.
* [ ] Run a first backup: `docker compose exec app npm run backup`.
* [ ] Form emails: admin → **Forms → Email settings**, then **Send test email**. See the Staff guide, part 14.
* [ ] Recommended: pictures from the CDN (Deployment guide, section 7). The site works without it, but it loads faster with it.
* [ ] Optional: automatic deploys from GitHub (Deployment guide, section 10, "Automatic deploys"). Until it is set up, pushing to GitHub changes nothing on the live site.

---

## Later: updating the code

Content edited in the admin is never touched by code updates.

```bash
cd /srv/acpet
bash deploy/update.sh            # latest main; backs up the database first
bash deploy/update.sh <commit>   # go back to an older version if something breaks
```

## If something goes wrong

| Problem | What to do |
|---|---|
| The site shows "502" or does not load | Run `docker compose ps` and `docker compose logs --tail 50 app` |
| The certificate is not created | The DNS does not point at the server yet, or ports 80/443 are closed in the security group. Check with `nslookup` |
| Pictures are missing | Run `docker compose exec app npm run check-media` and copy the files it lists |
| Picture uploads fail in the admin | Run `sudo chown -R 1000:1000 data public/wp-content public/_opt` |
| Login works but every page reloads to login | `SESSION_SECRET` is empty or changed, or Cloudflare's orange cloud is on (see step 6) |
| "Too many attempts" for everyone at once | Cloudflare's orange cloud is on: switch the record to DNS only (step 6) |
