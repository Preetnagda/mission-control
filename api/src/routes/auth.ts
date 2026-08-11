import { Router } from 'express';

import { validate } from '../middleware/validate';
import { login, loginSchema } from '../modules/auth/auth.controller';

export const authRouter = Router();

authRouter.post('/login', validate(loginSchema), login);
