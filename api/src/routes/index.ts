import { Router } from 'express';

import { authRouter } from './auth';
import { invitationRouter } from './invitation';
import { missionRouter } from './mission';
import { organizationRouter } from './organization';
import { skillRouter } from './skill';
import { userRouter } from './user';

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
apiRouter.use('/invitations', invitationRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/skills', skillRouter);
apiRouter.use('/missions', missionRouter);
