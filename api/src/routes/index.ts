import { Router } from 'express';

import { authRouter } from './auth';
import { organizationRouter } from './organization';

/**
 * Root API router. Feature routers mount here, so `index.ts` only ever knows
 * about this one object.
 */
export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/organizations', organizationRouter);

// Mounted as features land:
// apiRouter.use('/missions', missionRouter);
