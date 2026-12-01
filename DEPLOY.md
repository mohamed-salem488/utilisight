# Deploy on a VPS (Ubuntu 22.04 / 24.04, SSH only)

One `docker compose` project: the app (Node, with the PDF and OCR tools it needs) behind **Caddy**, which fetches and renews a free Let's Encrypt certificate for your domain. Accounts, sessions and saved companies live in the named volume `utilisight_data`, so they survive restarts, rebuilds and `docker compose down`. A nightly script tars that volume to `/var/backups/utilisight`.

## What you need first

- A **domain or subdomain** whose DNS **A record** points at the VPS IP. Automatic HTTPS needs it; without a domain the app can only run on plain http.
- Root (or sudo) SSH access to a fresh Ubuntu box.
- Ports **22, 80 and 443** open to the internet. 80/443 are required for the certificate.

Sizing: 2 GB RAM / 1 vCPU / 20 GB disk is the minimum that works (2 GB swap strongly recommended, step 4). 4 GB RAM / 2 vCPU / 40 GB disk is comfortable, and OCR on scanned PDFs is noticeably faster.

## 1. Point DNS at the box

At the DNS provider: `A  app.example.com  ->  <VPS IP>`. Wait until `ping app.example.com` returns the VPS IP (usually minutes, up to an hour).

## 2. Put the code on the box

The repo is private, so clone it with a token, or copy a checkout up:

    ssh root@<IP> 'apt-get update && apt-get install -y git'
    ssh root@<IP> 'git clone https://<github-user>:<token>@github.com/mohamed-salem488/utilisight.git /opt/utilisight'

## 3. Install Docker

    ssh root@<IP> 'curl -fsSL https://get.docker.com | sh && docker compose version'

## 4. Swap, on a 2 GB box

    ssh root@<IP> 'fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo "/swapfile none swap sw 0 0" >> /etc/fstab'

## 5. Configure and start

    ssh root@<IP> 'cd /opt/utilisight && cp .env.example .env && sed -i "s/^DOMAIN=.*/DOMAIN=app.example.com/" .env && docker compose up -d --build'

The first build takes roughly 3 to 6 minutes: it compiles the React client and installs poppler + tesseract in the runtime image. Watch it:

    ssh root@<IP> 'cd /opt/utilisight && docker compose logs -f app'
    ssh root@<IP> 'cd /opt/utilisight && docker compose logs -f caddy'    # "certificate obtained successfully" = TLS live

Then open `https://app.example.com`.

## 6. Firewall

    ssh root@<IP> 'apt-get install -y ufw && ufw allow OpenSSH && ufw allow 80,443/tcp && ufw --force enable'

(Skip if Rooyai already gives you a firewall; keep 22, 80, 443 open either way.)

## 7. Nightly backup

    ssh root@<IP> 'install -m 755 /opt/utilisight/deploy/backup.sh /usr/local/bin/utilisight-backup && /usr/local/bin/utilisight-backup'
    ssh root@<IP> 'echo "15 3 * * * /usr/local/bin/utilisight-backup >> /var/log/utilisight-backup.log 2>&1" | crontab -'

Backups land in `/var/backups/utilisight/`, 14 days kept. They sit on the same disk as the data, so copy them off the box regularly:

    rsync -av root@<IP>:/var/backups/utilisight/ ./utilisight-backups/

Restore:

    ssh root@<IP> 'cd /opt/utilisight && docker compose stop app && ./deploy/restore.sh /var/backups/utilisight/data-2026-12-01-031500.tar.gz && docker compose start app'

## 8. Updating the app

    ssh root@<IP> 'cd /opt/utilisight && git pull && docker compose up -d --build'

The data volume is untouched by rebuilds.

## Check it worked

- `https://app.example.com` loads with a valid padlock; signup works; a page reload keeps you signed in.
- `docker compose ps` shows `app` as healthy.
- Restart test: `docker compose restart app`, sign in again, and the companies you saved are still listed.
- `docker compose logs caddy | grep -i error` is quiet.

## Notes

- Only one app replica: data is JSON files on disk and sessions live in process memory, so do not scale `app` beyond 1.
- Uploaded statements are parsed in `/tmp` inside the container and deleted; they are never stored on the volume.
- Not built yet: email verification and password reset. Anyone who can reach the site can create an account, so treat this as a demo until those exist.

## If something goes wrong

- **Caddy logs `no such host` / certificate fails**: DNS does not point here yet. Check `dig +short app.example.com`, wait, then `docker compose restart caddy`.
- **`EACCES` or `permission denied` writing to `/data`**: the volume came up owned by root. Fix once: `docker compose exec -u root app chown -R node:node /data`, then `docker compose restart app`.
- **Build killed (exit 137)**: out of memory. Add the swap from step 4, then `docker compose up -d --build` again.
- **Port 80/443 already in use**: something else on the box is listening (`ss -tlnp | grep -E ':80|:443'`). Stop it, or run Caddy on other ports and put Rooyai's proxy in front.
- **Disk filling up**: `docker system df`, then `docker image prune -f` and `docker builder prune -f`.

## No domain?

Automatic HTTPS needs a real hostname. Options, in order of preference:

1. Free subdomain (DuckDNS, `something.duckdns.org`): same steps, just point the A record there.
2. Self-signed certificate: in `Caddyfile` replace the `{$DOMAIN}` line with `{$DOMAIN} { tls internal ... }` — works, but every visitor sees a browser warning.
3. Plain http only: remove the `443` port mappings and set `REQUIRE_HTTPS: "0"` in `docker-compose.yml`. Fine for a quick look on the IP, not for anything real.
