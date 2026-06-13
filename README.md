# 🔥 EmberFI

A free, no-signup **FIRE (Financial Independence, Retire Early) calculator** with:

- **Standard FIRE** — your portfolio fully funds your spending
- **Barista FIRE** — part-time income covers part of the bills
- **Expat FIRE** — retire where your money stretches further
- **Boglehead mode** — low-cost index-fund assumptions (5% real return, 3.5% SWR)

Built with React + Vite, hosted free on **Azure Static Web Apps**, and deployed
automatically on every push to `main`.

## Develop

```bash
npm install
npm run dev
```

## Build

```bash
npm run build   # outputs to /dist
```

## Deploy

Pushing to `main` triggers `.github/workflows/azure-static-web-apps.yml`, which
builds and uploads to Azure Static Web Apps. The only required repo secret is
`AZURE_STATIC_WEB_APPS_API_TOKEN` (created automatically when you connect the
repo to a new Static Web App in the Azure Portal).

> EmberFI is an educational tool, not financial advice.
