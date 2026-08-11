import { Router } from 'express';

import { authenticate } from '../access/authenticate';
import { requirePermission } from '../access/requirePermission';
import { listUsers } from '../modules/user/user.controller';

export const userRouter = Router();

userRouter.get('/', authenticate, requirePermission('member:read'), listUsers);
