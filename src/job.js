const puppeteer = require('puppeteer');
const { sleep } = require('./utils');

function createJobRunner({ config, logger, onState }) {
  return async function runJob(jobId, source = 'schedule', actionOverride) {
    const startedAt = Date.now();
    onState({
      lastRun: { jobId, source, startedAt: new Date(startedAt).toISOString() },
      lastError: null,
      lastDurationMs: null
    });

    let browser;
    let page;

    try {
      browser = await puppeteer.launch({
        headless: !config.headful,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      });
      page = await browser.newPage();
      page.setDefaultTimeout(config.timeoutMs);
      logger.info({ jobId, source }, '[JOB] browser started');

      await page.goto(config.loginUrl, { waitUntil: 'networkidle0', timeout: config.timeoutMs });
      await page.waitForFunction(() => document.readyState === 'complete', { timeout: config.timeoutMs });
      logger.info({ jobId, source }, '[JOB] loaded login page (readyState=complete)');

      const cookieButton = await page.$('#onetrust-accept-btn-handler');
      if (cookieButton) {
        await cookieButton.click().catch(() => {});
        await sleep(300); // brief pause to let the banner disappear
        logger.info({ jobId, source }, '[JOB] accepted cookie banner');
      }

      await page.waitForSelector(config.selectors.user);
      await page.waitForSelector(config.selectors.pass);
      await page.waitForSelector(config.selectors.submit);
      logger.info({ jobId, source }, '[JOB] selectors ready');

      await page.click(config.selectors.user, { clickCount: 3 });
      await page.type(config.selectors.user, config.botUser, { delay: 20 });
      await page.click(config.selectors.pass, { clickCount: 3 });
      await page.type(config.selectors.pass, config.botPass, { delay: 20 });
      logger.info({ jobId, source }, '[JOB] credentials filled');

      const postLoginNavigation = page.waitForNavigation({
        waitUntil: 'networkidle0',
        timeout: config.timeoutMs
      }).catch(() => null);

      await page.click(config.selectors.submit);
      await postLoginNavigation;

      if (config.selectors.success) {
        await page.waitForSelector(config.selectors.success, { timeout: config.timeoutMs });
        logger.info({ jobId, source }, '[JOB] success selector detected (post-login)');
      } else if (config.loginSuccessUrl) {
        await page.waitForFunction(
          (expected) => window.location.href.startsWith(expected),
          { timeout: config.timeoutMs },
          config.loginSuccessUrl
        );
        logger.info({ jobId, source, url: config.loginSuccessUrl }, '[JOB] login success URL reached');
      }
      await page.waitForFunction(() => document.readyState === 'complete', { timeout: config.timeoutMs });
      logger.info({ jobId, source }, '[JOB] login page fully loaded');

      if (config.stopAfterLogin) {
        const lastDurationMs = Date.now() - startedAt;
        onState({ lastDurationMs });
        logger.info({ jobId, source, durationMs: lastDurationMs }, 'job completed (login-only)');
        return;
      }

      await page.goto(config.targetUrl, { waitUntil: 'networkidle0', timeout: config.timeoutMs });
      const actionSelector = pickActionSelector({ config, source, actionOverride });
      if (!actionSelector) {
        throw new Error('No action selector available for this action');
      }
      const expected = actionOverride || inferAction(source);
      logger.info({ jobId, source, expectedAction: expected, selector: actionSelector }, '[JOB] target page loaded');
      await page.waitForSelector(actionSelector);
      await page.click(actionSelector);
      logger.info({ jobId, source, expectedAction: expected, selector: actionSelector }, '[JOB] action clicked');

      if (config.selectors.success) {
        await page.waitForSelector(config.selectors.success, { timeout: config.timeoutMs });
        logger.info({ jobId, source }, '[JOB] success selector detected (post-action)');
      } else {
        await page.waitForNavigation({ waitUntil: 'networkidle0', timeout: config.timeoutMs }).catch(() => null);
        logger.info({ jobId, source }, '[JOB] post-action navigation observed');
      }

      const lastDurationMs = Date.now() - startedAt;
      onState({ lastDurationMs });
      logger.info({ jobId, source, durationMs: lastDurationMs }, 'job completed');
    } catch (err) {
      const lastDurationMs = Date.now() - startedAt;
      onState({ lastError: err, lastDurationMs });
      logger.error({ err, jobId, source, durationMs: lastDurationMs }, 'job error');
      await captureErrorScreenshot(page, logger);
      throw err;
    } finally {
      if (config.headful && config.headfulCloseDelayMs > 0) {
        logger.info({ jobId, source, delayMs: config.headfulCloseDelayMs }, '[JOB] headful delay before closing');
        await sleep(config.headfulCloseDelayMs);
      }
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  };
}

async function captureErrorScreenshot(page, logger) {
  if (!page) return;
  const screenshotPath = `error-${Date.now()}.png`;
  try {
    await page.screenshot({ path: screenshotPath, fullPage: true });
    logger.error({ screenshotPath }, 'captured error screenshot');
  } catch (shotErr) {
    logger.error({ err: shotErr }, 'failed to capture error screenshot');
  }
}

module.exports = {
  createJobRunner
};

function pickActionSelector({ config, source, actionOverride }) {
  if (actionOverride === 'entrata' && config.selectors.actionEntrata) return config.selectors.actionEntrata;
  if (actionOverride === 'uscita' && config.selectors.actionUscita) return config.selectors.actionUscita;
  if (source && String(source).toLowerCase().includes('uscita') && config.selectors.actionUscita) return config.selectors.actionUscita;
  if (source && String(source).toLowerCase().includes('entrata') && config.selectors.actionEntrata) return config.selectors.actionEntrata;
  // Legacy fallback; prefer actionEntrata/actionUscita.
  return config.selectors.action || config.selectors.actionEntrata || config.selectors.actionUscita;
}

function inferAction(source) {
  if (!source) return undefined;
  const lower = String(source).toLowerCase();
  if (lower.includes('uscita')) return 'uscita';
  if (lower.includes('entrata')) return 'entrata';
  return undefined;
}
