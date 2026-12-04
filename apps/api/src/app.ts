import fs from 'node:fs';
import path from 'node:path';
import express, { type ErrorRequestHandler, type Express } from 'express';
import type { AppContext } from './context.js';
import { AppError } from './errors.js';
import { createLimiter } from './ratelimit.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';

declare module 'http' {
  interface IncomingMessage {
    /** The raw request body, kept for webhook signature checks. */
    rawBody?: Buffer;
  }
}

export interface AppOptions {
  /** Folder with the built React app to serve (production without a CDN). */
  staticDir?: string;
}

export function createApp(ctx: AppContext, { staticDir }: AppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', ctx.config.trustProxy);

  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Basic limit for public form posts: 30 per 10 minutes per IP.
  const postLimiter = createLimiter({ windowMs: 10 * 60 * 1000, max: 30 });
  app.use('/api', (req, res, next) => {
    const exempt = req.method !== 'POST' || req.path.startsWith('/payments/webhook') || req.path.startsWith('/admin');
    if (!exempt && postLimiter.hit(req.ip ?? '')) {
      res.status(429).json({ error: 'Too many requests. Please wait a few minutes or contact us on WhatsApp.' });
      return;
    }
    next();
  });

  // Release unpaid holds, and in demo mode put the sample data back when it is due. Serverless
  // hosts pause between requests, so do it on requests, at most once a minute per instance.
  let lastSweep = 0;
  app.use('/api', async (_req, _res, next) => {
    if (Date.now() - lastSweep > 60_000) {
      lastSweep = Date.now();
      try {
        if (await ctx.demo?.resetIfDue()) console.log('Demo data reset.');
        const n = await ctx.inventory.expireStaleHolds(ctx.db);
        if (n) console.log(`Released ${n} unpaid booking hold(s).`);
      } catch (err) {
        console.error('Housekeeping sweep failed:', err instanceof Error ? err.message : err);
      }
    }
    next();
  });

  app.use('/api/admin', adminRouter(ctx));
  app.use('/api', publicRouter(ctx));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    // Single-page app: any other GET that wants HTML gets index.html, and React Router takes over.
    const indexHtml = path.join(staticDir, 'index.html');
    app.use((req, res, next) => {
      if (req.method === 'GET' && req.accepts('html')) res.sendFile(indexHtml);
      else next();
    });
  }

  const onError: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message, ...err.extra });
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON.' });
      return;
    }
    if (e.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request too large.' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  };
  app.use(onError);

  return app;
}
