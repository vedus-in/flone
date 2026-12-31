# Running flone.run

This is how the hosted copy at flone.run is deployed. To run your own Flone, see [self-hosting](self-hosting.md).

flone.run is a Coolify service on a server it shares with live products. **Never on that server:** build an image, prune Docker, restart Docker, or change Coolify's proxy.

| Container | Job | Most CPU | Most memory |
| --- | --- | --- | --- |
| `flone-app` | The website and the app | 0.75 | 1 GB |
| `flone-db` | Postgres 18 | 0.5 | 512 MB |
| `flone-cron` | Triggers recurring tickets once a minute | 0.1 | 64 MB |

## Settings

Set these on the service in Coolify. It generates the database password and the cron secret itself.

| Variable | Value |
| --- | --- |
| `FLONE_VERSION` | The full commit ID to run. The "Image" job on GitHub publishes one image for every push to `main`. |
| `APP_URL` | `https://flone.run` |
| `EMAIL_FROM` | The sender. Its domain must be verified in Resend. |
| `RESEND_API_KEY` | A Resend key that can only send. Without it nobody can confirm an address, so nobody can sign in with a password. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The "flone.run" web client in the Google Cloud project `flone-run`. |
| `S3_ENDPOINT` | `https://<Cloudflare account ID>.r2.cloudflarestorage.com`. The variable of the same name in the GitHub repository must match; see [Attachments](#attachments). |
| `S3_BUCKET` | `flone-attachments` |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | An R2 key with "Object Read & Write" on that one bucket and nothing else. |

The domain on `flone-app` is `https://flone.run:3000`. The 3000 is the port inside the container. The other two containers get no domain.

## Attachments

Images and videos are in a private Cloudflare R2 bucket. Videos, and everything agents attach, go straight to R2. An image attached in the browser goes through `flone-app`, which holds it in memory for as long as that takes. Every file is shown straight from R2.

- **The address is compiled into the image.** The "Image" job reads it from the repository variable `S3_ENDPOINT` (GitHub → Settings → Secrets and variables → Actions → Variables). Set it before the job runs. If it does not match the one in Coolify, browsers block every file, and `flone-app` logs `browsers will block the bucket`.
- **The bucket has no public address**: no custom domain, and the `r2.dev` one stays off. Signed links only work on `S3_ENDPOINT`.
- **Its CORS policy** allows `PUT` from `https://flone.run` with the `content-type` header; see [self-hosting](self-hosting.md#attachments). Without it nobody can upload a video from the browser.
- **Each person can store 10 GB.** `STORAGE_LIMIT_GB` changes it for everyone.
- Database backups do not include the files.

## Update

1. Merge to `main` and wait for the "Image" job.
2. In Coolify, set `FLONE_VERSION` to the new commit ID. Paste [`deploy/coolify.yml`](../deploy/coolify.yml) again if it changed.
3. Press Restart. The app applies database migrations as it starts.

To go back, do the same with the previous commit ID. That is safe when the newer version added nothing to `prisma/migrations/`.

## Back up

```sh
docker exec $(docker ps -qf name=flone-db) pg_dump -U flone -Fc flone > flone.dump
```
