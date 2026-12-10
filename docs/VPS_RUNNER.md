# Running Checks & Hosting on Your Private Server (VPS)

Your GitHub repository is already **private**. Automated quality checks run on every change right away, and you can switch them to run on your own private server whenever you're ready.

## Step 1 — Connect Your Server as a Private GitHub Runner

1. Open your private repository on GitHub:
   `https://github.com/Pukujan/global-risk-classifier`
2. Go to **Settings → Actions → Runners → New self-hosted runner**.
3. Pick **Linux** (for most cloud servers) and follow the short copy-paste setup shown on that page inside your server terminal.
4. Start the runner as a background service on your server so it stays online automatically after reboots:
   ```bash
   sudo ./svc.sh install
   sudo ./svc.sh start
   ```

## Step 2 — Switch Automated Checks to Your Private Server

1. In your GitHub repository, go to **Settings → Secrets and variables → Actions → Variables**.
2. Click **New repository variable**.
3. Set the name to `USE_SELF_HOSTED_RUNNER` and the value to `true`.
4. From that moment on, every push and pull request runs all guardrails, type checks, builds, and tests directly on your private server.

## Step 3 — Optional: Enable Live Research Tests in Automated Checks

If you also want your automated checks to test live database and live research connections, add your private workspace keys under **Settings → Secrets and variables → Actions → Secrets**. Without those keys, all deterministic state, fuzzing, metamorphic, and holdout checks still run cleanly on every update.

## Step 4 — Running the Live App on Your Server

1. Clone the repository onto your server and install dependencies:
   ```bash
   npm ci
   ```
2. Copy `.env.example` to `.env` and fill in your private workspace and research keys (never commit `.env`).
3. Build and start the app:
   ```bash
   npm run build
   npm start
   ```
4. The app listens on port `3001` by default (you can change this with the `PORT` setting in `.env`). Put a standard web proxy like Caddy or Nginx in front of it if you want a custom domain with automatic HTTPS.
