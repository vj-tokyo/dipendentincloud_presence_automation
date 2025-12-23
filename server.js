#!/usr/bin/env node
const Fastify = require('fastify');
const PQueue = require('p-queue').default;

const { loadConfig, validateConfig } = require('./src/config');
const { buildScheduledTasks, scheduleCronJobs } = require('./src/scheduler');
const { createJobRunner } = require('./src/job');
const { createJobId } = require('./src/utils');
const logger = require('./src/logger');

const configPromise = loadConfig(logger);

let config;
async function bootstrap() {
  config = await configPromise;
  validateConfig(config);

  const fastify = Fastify({ logger });
  const queue = new PQueue({ concurrency: 1 });
  const scheduledTasks = buildScheduledTasks(config.schedules);

  const state = {
    lastRun: null,
    lastError: null,
    lastDurationMs: null
  };

  const runJob = createJobRunner({
    config,
    logger: fastify.log,
    onState: (patch) => {
      if (patch.lastRun !== undefined) state.lastRun = patch.lastRun;
      if (patch.lastError !== undefined) state.lastError = patch.lastError;
      if (patch.lastDurationMs !== undefined) state.lastDurationMs = patch.lastDurationMs;
    }
  });

  fastify.get('/healthz', async () => ({
    ok: true,
    queued: queue.size,
    pending: queue.pending
  }));

  fastify.get('/status', async () => ({
    lastRun: state.lastRun,
    lastError: state.lastError ? state.lastError.message : null,
    lastDurationMs: state.lastDurationMs
  }));

fastify.post('/click', async (request, reply) => {
  const actionOverride = request.body?.action;
  const jobId = createJobId();
  queue
    .add(() => runJob(jobId, 'api', actionOverride))
    .catch((err) => fastify.log.error({ err, jobId }, 'job failed'));
  reply.code(202);
  return { jobId };
});

  if (config.headful && config.stopAfterLogin) {
    fastify.log.info('Headful + stopAfterLogin: skipping scheduled jobs for safe testing');
  } else {
    scheduleCronJobs({
      scheduledTasks,
      config,
      logger: fastify.log,
      queue,
      runJob
    });
  }

  fastify.listen({ port: config.port, host: '0.0.0.0' }, (err, address) => {
    if (err) {
      fastify.log.error(err);
      process.exit(1);
    }
    fastify.log.info({ address, headful: config.headful }, 'service started');
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start service:', err);
  process.exit(1);
});
