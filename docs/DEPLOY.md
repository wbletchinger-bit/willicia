# Deploying Willicia

Built in this repository, pulled and run on your server as a container.

## The shape of it

Photos never travel through the server. The loop is:

```
your machine                          git                    server
────────────                          ───                    ──────
scans/ (masters, never committed)
  │
  ├─ npm run photos:ingest
  │    ├─ public/photos/  (web JPEGs) ──┐
  │    └─ data/photos.json (metadata) ──┤
  │                                     ├── push ──► pull
  └─ edit metadata by hand ─────────────┘                │
                                                         ├─ docker compose build
                                                         └─ docker compose up -d
```

Ingest runs on **your machine**, not the server. `sharp` is a devDependency and
never enters the runtime image. The server only ever sees finished JPEGs.

## First deploy

On the server:

```bash
git clone <this repo> willicia
cd willicia
docker compose up -d --build
```

That listens on `127.0.0.1:3000`. Point your reverse proxy at it. Caddy:

```
willicia.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Compose binds to loopback deliberately. If you expose `3000` to the world you
are serving plain HTTP with no TLS, and an unlisted URL sent in clear text is
not unlisted for long.

## Adding a roll

```bash
# on your machine
cp -r ~/scans/2026-03-ektar-mamiya scans/
npm run photos:ingest          # builds derivatives, prints new roll ids
$EDITOR data/photos.json       # fill in stock, camera, shotOn, places
git add data/photos.json public/photos
git commit -m "Add Ektar roll, March 2026"
git push
```

```bash
# on the server
git pull && docker compose up -d --build
```

The rebuild is required. `/darkroom` is prerendered at build time, so the
manifest is baked into HTML rather than read per request. That is what makes
the page fast, and it is the reason new photos need a build rather than just a
file copy.

## When rebuilding for every roll gets old

Baking photos into the image is the right default: it is immutable, and the
image is exactly what you tested. The cost is that the image grows with the
archive and every new roll is a new image layer.

Once that stings, uncomment the volume in `docker-compose.yml`:

```yaml
volumes:
  - ./public/photos:/app/public/photos:ro
```

New image files then appear without a rebuild. You still need one rebuild when
the **manifest** changes, because the page is prerendered from it.

## Could this skip Node entirely?

Yes, and it is worth knowing. Every route here is static, so
`output: 'export'` would emit plain files you could serve from `nginx:alpine`
with no Node process and a far smaller image.

The setup uses `output: 'standalone'` instead, which keeps the door open for
anything dynamic later: a password gate on `/darkroom`, an upload endpoint, a
search route. If you are confident the site stays static, switching to export
is a two-line change and a simpler Dockerfile.

## Operating it

```bash
docker compose logs -f willicia      # logs
docker compose ps                    # health status
docker compose restart willicia      # restart
docker compose down                  # stop and remove
```

The healthcheck fetches `/darkroom` rather than opening a socket, so a
container that boots but cannot render the gallery reports unhealthy instead of
quietly serving errors.

## Things that will bite you

**Connection refused, but the container is running.** The standalone server
binds to localhost unless `HOSTNAME=0.0.0.0` is set, and localhost inside a
container is not reachable from outside it. Both the Dockerfile and the compose
file set it; if you write your own `docker run`, pass it yourself.

**Gallery shows the empty state after deploying.** `data/photos.json` was not
committed. Check `git status` on your machine, and confirm `.gitignore` is not
excluding it. That file holds metadata that exists nowhere else, so if it is
missing, find out why before re-running anything.

**Images 404 but the page loads.** `public/photos/` was not committed, or a
stale volume mount is shadowing it with an empty directory.
