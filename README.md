# DipendentiInCloud Presence Automation

Always-on local HTTP service that uses Puppeteer to automate backoffice login and presence tracking with queued processing (concurrency: 1).

## Requirements
- Node.js 18+ (macOS)
- No database or Docker required

## Quick Setup
```bash
npm install
# Create a .env file with required variables (see configuration section) and fill in URLs/credentials/selectors.
```

## Configuration (.env)
Main variables: `PORT`, `LOGIN_URL`, `LOGIN_SUCCESS_URL`, `TARGET_URL`, `BOT_USER`, `BOT_PASS`, `HEADFUL`, `STOP_AFTER_LOGIN`, `HEADFUL_CLOSE_DELAY_MS`, `SKIP_HOLIDAYS`, `HOLIDAYS_FILE`, `HOLIDAYS`, `SELECTOR_*`, `SCHEDULE_*`.
Pre-compiled selectors from provided markup:
- `SELECTOR_USER=[data-testid="login-email"] input`
- `SELECTOR_PASS=[data-testid="login-password"] input`
- `SELECTOR_SUBMIT=button[data-testid="login-submit"]`
- `SELECTOR_ACTION_ENTRATA=button[dic-btn-create][text="Timbra entrata"]`
- `SELECTOR_ACTION_USCITA=button[dic-btn-delete][text="Timbra uscita"]`
- `SELECTOR_SUCCESS` to be set if you want post-action confirmation.
To update them: open DevTools, inspect field/button, right click → Copy → Copy selector, then paste into `.env`.
- `LOGIN_SUCCESS_URL` is verified after login (default: dashboard). Modify if redirect changes.
- `HEADFUL_CLOSE_DELAY_MS` (default 2000) adds a pause before closing browser in headful mode, so you can see the final page.
- `SKIP_HOLIDAYS`, `HOLIDAYS_FILE` (file with one date per line `yyyy-mm-dd`) and `HOLIDAYS` (fallback comma-separated): with `SKIP_HOLIDAYS=true` scheduled slots skip listed dates.
- `FETCH_HOLIDAYS_FROM_API` (default false), `HOLIDAYS_API_BASE` (default Nager.Date), `COUNTRY_CODE` (default IT): if enabled, downloads holidays at startup (current year and next if December) and saves/updates in `HOLIDAYS_FILE`; if fetch fails, still saves fallback (file/env) so you always have offline cache.
- `LOG_LEVEL` (default `info`): Pino/Fastify log level.
- Local holidays not covered by API (e.g. 29/06 Rome) should be added to `holidays.txt` or `HOLIDAYS` to force skip.
- `HOLIDAYS_STATIC_FILE` (e.g. `holidays.static.txt`): read-only file with local holidays that shouldn't be lost when cache is rewritten (e.g. 29/06 Rome).

Configurable scheduled times in `.env` (HH:MM, 24h format). Empty = disable that slot:
```env
SCHEDULE_ENTRATA_MORNING=09:00
SCHEDULE_USCITA_LUNCH=13:00
SCHEDULE_ENTRATA_AFTERNOON=14:00
SCHEDULE_USCITA_EVENING=18:00
# TZ=Europe/Rome
```
To test only login without clicking final button: `STOP_AFTER_LOGIN=true` (in this case `TARGET_URL`/`SELECTOR_ACTION` are not required).
Note: if you set `HEADFUL=true` **and** `STOP_AFTER_LOGIN=true`, scheduler doesn't start (no default schedules) for safe/manual testing.

## Project Structure
- `server.js`: Fastify entrypoint and queue/scheduler/API wiring.
- `src/config.js`: loads and validates configuration (`.env`, `holidays.txt`).
- `src/holidays.js`: loads holidays from file/env and optionally from API, with file saving.
- `src/job.js`: Puppeteer runner for login and click.
- `src/scheduler.js`: builds Monday-Friday cron and holiday skipping.
- `src/utils.js`: shared utilities (id, sleep, holiday calculation).
- `src/logger.js`: Pino logger configuration with ISO timestamp and configurable level.
- `holidays.txt`: holiday list (one date per line `yyyy-mm-dd`).

## Startup
```bash
npm start
# Server on http://127.0.0.1:$PORT (default 3000)
```

## Headful Debug
Set `HEADFUL=true` in `.env` to see browser and follow steps. In production leave `HEADFUL=false` (default headless).

## API
- `GET /healthz` → `{ ok: true, queued, pending }`
- `GET /status` → last job (`lastRun`, `lastError`, `lastDurationMs`)
- `POST /click` → queues a job, returns `202` with `{ jobId }`

Quick trigger:
```bash
curl -X POST http://127.0.0.1:${PORT:-3000}/click
```

## Queue and Robustness
- `PQueue` queue with `concurrency: 1`; extra requests stay queued.
- Default timeout: 30s; no `sleep`, only `waitForSelector`/`waitForNavigation`.
- Error screenshot: `error-<timestamp>.png`.
- Browser and context are always closed in `finally`.
- Daily scheduler (cron, system timezone or `TZ`): times from `.env` (default 09:00 entry, 13:00 exit, 14:00 entry, 18:00 exit) executed only Mon-Fri; with `SKIP_HOLIDAYS=true`, dates in `HOLIDAYS_FILE` (or `HOLIDAYS` if file doesn't exist) are skipped. Each slot enqueues a job as if calling `/click`.

## Keep Service Always On with pm2
```bash
npm install -g pm2
pm2 start server.js --name auto-button
pm2 save          # save process list
pm2 startup       # generate boot startup script
```
For logs: `pm2 logs auto-button`.

## Selector Notes
- Update selectors when frontend changes.
- Prefer stable selectors (id/data-attr) over generated classes.
- If the site shows a banner/captcha, add corresponding selectors and handle clicking in code.
