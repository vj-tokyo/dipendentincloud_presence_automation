const cron = require('node-cron');
const { createJobId, isHoliday } = require('./utils');

function buildScheduledTasks(times) {
  const entries = [
    { time: times.entrataMorning, label: 'entrata-09' },
    { time: times.uscitaLunch, label: 'uscita-13' },
    { time: times.entrataAfternoon, label: 'entrata-14' },
    { time: times.uscitaEvening, label: 'uscita-18' }
  ];
  return entries
    .filter((entry) => entry.time)
    .map(({ time, label }) => {
      const cronExpr = toCron(time);
      return { cronExpr, label };
    });
}

function toCron(timeStr) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) {
    throw new Error(`Invalid time format for schedule: ${timeStr} (expected HH:MM)`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Invalid time value for schedule: ${timeStr}`);
  }
  // Run only Monday–Friday
  return `0 ${minute} ${hour} * * 1-5`;
}

function scheduleCronJobs({ scheduledTasks, config, logger, queue, runJob }) {
  const tz = process.env.TZ; // optional: set TZ=Europe/Rome for consistency
  scheduledTasks.forEach(({ cronExpr, label }) => {
    cron.schedule(
      cronExpr,
      () => {
        if (config.skipHolidays && isHoliday(new Date(), config.holidays)) {
          logger.info({ label }, 'holiday skip: not enqueuing job');
          return;
        }
        const jobId = createJobId();
        logger.info({ jobId, label }, 'enqueuing scheduled job');
        queue
          .add(() => runJob(jobId, label, inferAction(label)))
          .catch((err) => logger.error({ err, jobId, label }, 'scheduled job failed'));
      },
      { timezone: tz }
    );
  });
  logger.info({ timezone: tz || 'system', tasks: scheduledTasks.map((t) => t.label), holidays: config.holidays }, 'cron jobs scheduled');
}

module.exports = {
  buildScheduledTasks,
  scheduleCronJobs,
  toCron
};

function inferAction(label) {
  if (!label) return undefined;
  const lower = String(label).toLowerCase();
  if (lower.includes('uscita')) return 'uscita';
  if (lower.includes('entrata')) return 'entrata';
  return undefined;
}
