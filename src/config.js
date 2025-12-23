const dotenv = require('dotenv');
const { loadHolidays } = require('./holidays');

dotenv.config();

function parseBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') return defaultValue;
  return String(value).toLowerCase() === 'true';
}

async function loadConfig(logger) {
  const cfg = {
    port: Number(process.env.PORT) || 3000,
    loginUrl: process.env.LOGIN_URL,
    targetUrl: process.env.TARGET_URL,
    botUser: process.env.BOT_USER,
    botPass: process.env.BOT_PASS,
    headful: parseBool(process.env.HEADFUL, false),
    loginSuccessUrl: process.env.LOGIN_SUCCESS_URL || 'https://secure.dipendentincloud.it/it/app/dashboard',
    stopAfterLogin: parseBool(process.env.STOP_AFTER_LOGIN, false),
    headfulCloseDelayMs: Number(process.env.HEADFUL_CLOSE_DELAY_MS || 2000),
    schedules: {
      entrataMorning: process.env.SCHEDULE_ENTRATA_MORNING || '09:00',
      uscitaLunch: process.env.SCHEDULE_USCITA_LUNCH || '13:00',
      entrataAfternoon: process.env.SCHEDULE_ENTRATA_AFTERNOON || '14:00',
      uscitaEvening: process.env.SCHEDULE_USCITA_EVENING || '18:00'
    },
    skipHolidays: parseBool(process.env.SKIP_HOLIDAYS, false),
    holidays: [], // loaded asynchronously below
    holidaysFile: process.env.HOLIDAYS_FILE,
    holidaysStaticFile: process.env.HOLIDAYS_STATIC_FILE,
    holidaysEnv: (process.env.HOLIDAYS || '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean),
    holidaysFetch: {
      enabled: parseBool(process.env.FETCH_HOLIDAYS_FROM_API, false),
      baseUrl: process.env.HOLIDAYS_API_BASE || 'https://date.nager.at/api/v3/PublicHolidays',
      countryCode: process.env.COUNTRY_CODE || 'IT'
    },
    selectors: {
      // Update selectors by copying from DevTools: right click -> Copy -> Copy selector.
      user: process.env.SELECTOR_USER,
      pass: process.env.SELECTOR_PASS,
      submit: process.env.SELECTOR_SUBMIT,
      action: process.env.SELECTOR_ACTION,
      actionEntrata: process.env.SELECTOR_ACTION_ENTRATA,
      actionUscita: process.env.SELECTOR_ACTION_USCITA,
      success: process.env.SELECTOR_SUCCESS
    },
    timeoutMs: 30_000
  };
  cfg.holidays = await loadHolidays({
    filePath: cfg.holidaysFile,
    staticFilePath: cfg.holidaysStaticFile,
    envList: cfg.holidaysEnv,
    fetchConfig: cfg.holidaysFetch,
    logger
  });
  return cfg;
}

function validateConfig(cfg) {
  const required = ['loginUrl', 'botUser', 'botPass', 'selectors.user', 'selectors.pass', 'selectors.submit'];
  if (!cfg.stopAfterLogin) {
    required.push('targetUrl', 'selectors.actionEntrata', 'selectors.actionUscita');
  }
  const missing = required.filter((key) => {
    const parts = key.split('.');
    return parts.reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), cfg) === undefined;
  });
  if (missing.length) {
    console.error('Missing required configuration:', missing.join(', '));
    process.exit(1);
  }
}

module.exports = {
  loadConfig,
  validateConfig
};
