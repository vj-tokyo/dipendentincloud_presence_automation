const fs = require('fs');
const path = require('path');
const axios = require('axios');

function loadHolidaysFromFile(filePath, logger) {
  if (!filePath) return [];
  try {
    const content = fs.readFileSync(path.resolve(filePath), 'utf8');
    const list = content
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));
    logger?.info({ count: list.length }, '[HOLIDAYS] loaded from file');
    return list;
  } catch (err) {
    logger?.warn({ filePath, err }, '[HOLIDAYS] could not read file, returning empty list');
    return [];
  }
}

async function fetchHolidaysFromApi({ baseUrl, countryCode, year, logger }) {
  const url = `${baseUrl}/${year}/${countryCode}`;
  logger?.info({ url }, '[HOLIDAYS] fetching from API');
  const res = await axios.get(url, { timeout: 5000 });
  const dates = (res.data || [])
    .map((item) => item.date)
    .filter(Boolean)
    .map((d) => d.trim());
  logger?.info({ count: dates.length, year }, '[HOLIDAYS] fetched from API');
  return dates;
}

function saveHolidaysToFile(filePath, dates, logger) {
  if (!filePath) return;
  try {
    fs.writeFileSync(path.resolve(filePath), dates.join('\n'), 'utf8');
    logger?.info({ filePath, count: dates.length }, '[HOLIDAYS] saved to file');
  } catch (err) {
    logger?.warn({ filePath, err }, '[HOLIDAYS] failed to save file');
  }
}

async function loadHolidays({ filePath, staticFilePath, envList, fetchConfig, logger }) {
  const fromFile = loadHolidaysFromFile(filePath, logger);
  const staticList = loadHolidaysFromFile(staticFilePath, logger);
  if (!fetchConfig?.enabled) {
    return dedupe([...envList, ...fromFile, ...staticList]);
  }

  const now = new Date();
  const years = [now.getFullYear()];
  if (now.getMonth() === 11) {
    years.push(now.getFullYear() + 1);
  }

  const apiDates = [];
  for (const y of years) {
    try {
      const result = await fetchHolidaysFromApi({ ...fetchConfig, year: y, logger });
      apiDates.push(...result);
    } catch (err) {
      logger?.warn({ year: y, err }, '[HOLIDAYS] API fetch failed, fallback to file/env');
    }
  }

  if (apiDates.length) {
    const merged = dedupe([...apiDates, ...envList, ...fromFile, ...staticList]);
    saveHolidaysToFile(filePath, merged, logger);
    return merged;
  }

  const fallback = dedupe([...envList, ...fromFile, ...staticList]);
  // If fetch is enabled but no API data, persist the fallback to keep offline cache fresh.
  if (fetchConfig?.enabled && filePath) {
    saveHolidaysToFile(filePath, fallback, logger);
  }
  return fallback;
}

function dedupe(list) {
  return Array.from(new Set(list));
}

module.exports = {
  loadHolidays
};
