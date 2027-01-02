# Observability

[OpenObserve](https://openobserve.ai/) provides the GUI and stores the logs, traces, and metrics emitted by the Node services through OpenTelemetry.

The image is pinned in [`Dockerfile`](./Dockerfile). OpenObserve listens on port `5080` and stores its standalone-mode data in `/data`.

The Dockerfile keeps three days of data (`ZO_COMPACT_DATA_RETENTION_DAYS`; OpenObserve rejects shorter global retention) and caps the query pool, memtable and footer caches, which OpenObserve otherwise sizes from the container's memory limit (8 GB on Railway). It also runs one or two threads per pool instead of one per CPU (8 on Railway) and skips the full-text index, so the hourly merge of small files doesn't run eight index builds at once. Without a retention limit the 5 GB volume filled up and ingestion stopped.

## Deploy to Railway

1. Create a Railway service from this repository with `/observability` as its root directory.
2. Add a persistent volume mounted at `/data`. **Do not deploy without a volume** or telemetry will be lost on every redeploy.
3. Set these service variables:

   ```text
   PORT=5080
   ZO_ROOT_USER_EMAIL=<admin email>
   ZO_ROOT_USER_PASSWORD=<long, unique password>
   ZO_CORS_ALLOWED_ORIGINS=https://highforthis.com
   ```

   Browser RUM posts to OpenObserve from the site's origin, so that origin must be allowed. OpenObserve v0.91.3 sends no `Access-Control-Allow-Origin` header at all when `ZO_CORS_ALLOWED_ORIGINS` is unset, despite its docs saying an empty value allows every origin.

4. Generate a public domain for the service and verify that `/healthz` responds successfully.
5. Sign in, then use **Data Sources → Recommended → Traces → OpenTelemetry** to copy the OTLP endpoint and authorization header. Create a dedicated ingestion user instead of using the root user for long-term ingestion.

The root credentials initialize the first user on a fresh `/data` volume. Keep them configured so a replacement volume can initialize successfully.

## Configure `graphql` and `web`

Set the following variables on each Railway service. The endpoint must include the OpenObserve organization (`default` below), but must not include a signal-specific suffix such as `/v1/traces`.

```text
OTEL_EXPORTER_OTLP_ENDPOINT=https://<openobserve-domain>/api/default
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <base64-credentials-from-openobserve>
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
```

Instead of `OTEL_EXPORTER_OTLP_HEADERS`, a service can set `OPENOBSERVE_USER` and `OPENOBSERVE_PASSWORD`, and the apps build the Basic authorization header from them. On Railway these can reference the observability service's variables, which a sealed `OTEL_EXPORTER_OTLP_HEADERS` can't:

```text
OPENOBSERVE_USER=${{observability.ZO_ROOT_USER_EMAIL}}
OPENOBSERVE_PASSWORD=${{observability.ZO_ROOT_USER_PASSWORD}}
```

`OTEL_EXPORTER_OTLP_HEADERS` wins when both are set.

The standard OTLP exporters append `/v1/logs`, `/v1/metrics`, and `/v1/traces` to that endpoint. OpenObserve's ingestion screen is the source of truth for the endpoint and authorization value.

Optional variables:

```text
LOG_LEVEL=info
OTEL_METRIC_EXPORT_INTERVAL=60000
OTEL_SDK_DISABLED=false
```

If `OTEL_EXPORTER_OTLP_ENDPOINT` is absent, the services continue to emit structured JSON logs to stdout but do not initialize OpenTelemetry exporters. Set `OTEL_SDK_DISABLED=true` to explicitly disable exporting.

## Configure browser RUM

In OpenObserve, open the RUM ingestion setup and create an application for the web frontend. Configure the following variables on the Railway `web` service using the values from the generated browser SDK configuration:

```text
OPENOBSERVE_RUM_APPLICATION_ID=<application ID>
OPENOBSERVE_RUM_CLIENT_TOKEN=<browser client token>
OPENOBSERVE_RUM_SITE=https://<openobserve-domain>
OPENOBSERVE_RUM_ORGANIZATION_IDENTIFIER=default
```

The browser client token is public by design. Use a dedicated browser ingestion token; never reuse the root account or the server-side `OTEL_EXPORTER_OTLP_HEADERS` credential. The site may be a hostname or URL, but should point to the OpenObserve server rather than its `/api/...` OTLP endpoint.

RUM collects page loads, fetches, long tasks, user interactions, browser errors, and same-origin distributed traces. It leaves out the scripts, fonts and pictures a page loads (`beforeSend` in `web/app/actions/public/rum.ts`), and it doesn't start for crawlers (`isReader()` in `rum-views.ts` beside it). Sampling can be changed independently:

```text
OPENOBSERVE_RUM_SESSION_SAMPLE_RATE=100
OPENOBSERVE_RUM_TRACE_SAMPLE_RATE=100
```

Each rate must be between `0` and `100`. RUM remains disabled when none of its required variables are present, and startup reports an incomplete configuration when only some are set.

## Admin dashboard

The admin's dashboard (`/admin`, on `web`) shows page views and performance for the three days kept here by querying OpenObserve's search API from the server. To keep more or fewer days, change `RETENTION_DAYS` in `web/app/actions/admin/dashboard/openobserve.ts` along with the Dockerfile; a test checks that they match. Set these on the Railway `web` service; the private address keeps the queries on Railway's network:

```text
OPENOBSERVE_URL=http://${{observability.RAILWAY_PRIVATE_DOMAIN}}:5080
OPENOBSERVE_USER=${{observability.ZO_ROOT_USER_EMAIL}}
OPENOBSERVE_PASSWORD=${{observability.ZO_ROOT_USER_PASSWORD}}
```

`OPENOBSERVE_ORG` picks another organization than `default`. Without the URL and credentials, the dashboard says which variables to set.

## Run locally

Docker is the default:

```bash
pnpm observability:dev
# equivalent to: pnpm observability:dev:docker
```

Podman is also supported:

```bash
pnpm observability:dev:podman
```

The scripts build the image, replace an existing development container, mount `.openobserve-data` at `/data`, and run OpenObserve in the foreground. Press `Ctrl-C` to stop it; data is preserved for the next run.

Local defaults are:

```text
URL=http://localhost:5080
ZO_ROOT_USER_EMAIL=root@example.com
ZO_ROOT_USER_PASSWORD=LocalOpenObserve123!
```

The startup output includes the OTLP variables needed by `graphql` and `web`. Override the defaults when needed:

```bash
ZO_ROOT_USER_EMAIL=me@example.com \
ZO_ROOT_USER_PASSWORD='a-different-local-password' \
OPENOBSERVE_PORT=5081 \
pnpm observability:dev:podman
```

Root credentials only initialize a new data directory. To use different credentials with existing `.openobserve-data`, change them in OpenObserve or remove the local data and start over.
