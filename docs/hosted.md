# Running flone.run

This is how the hosted copy at flone.run is deployed. To run your own Flone, see [self-hosting](self-hosting.md).

flone.run is a Coolify service on a server it shares with live products. **Never on that server:** build an image, prune Docker, restart Docker, or change Coolify's proxy.

| Container | Job | Most CPU | Most memory |
| --- | --- | --- | --- |
| `flone-app` | The website and the app | 0.75 | 1 GB |
| `flone-db` | Postgres 18 | 0.5 | 512 MB |
| `flone-cron` | Triggers reminders and recurring tickets once a minute | 0.1 | 64 MB |

## Settings

Set these on the service in Coolify. It generates the database password and the cron secret itself.

| Variable | Value |
| --- | --- |
| `FLONE_VERSION` | The full commit ID to run. The "Image" job on GitHub publishes one image for every push to `main`. |
| `APP_URL` | `https://flone.run` |
| `EMAIL_FROM` | The sender. Its domain must be verified in Resend. |
| `RESEND_API_KEY` | A Resend key that can only send. Without it nobody can confirm an address, so nobody can sign in with a password. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The "flone.run" web client in the Google Cloud project `flone-run`. |

The domain on `flone-app` is `https://flone.run:3000`. The 3000 is the port inside the container. The other two containers get no domain.

## Update

1. Merge to `main` and wait for the "Image" job.
2. In Coolify, set `FLONE_VERSION` to the new commit ID. Paste [`deploy/coolify.yml`](../deploy/coolify.yml) again if it changed.
3. Press Restart. The app applies database migrations as it starts.

To go back, do the same with the previous commit ID. That is safe when the newer version added nothing to `prisma/migrations/`.

## Back up

```sh
docker exec $(docker ps -qf name=flone-db) pg_dump -U flone -Fc flone > flone.dump
```
