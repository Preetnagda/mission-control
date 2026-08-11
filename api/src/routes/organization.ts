import { Router } from 'express';

import { validate } from '../middleware/validate';
import {
  checkName,
  checkNameSchema,
  createOrganization,
  createOrganizationSchema,
} from '../modules/organization/organization.controller';

export const organizationRouter = Router();

organizationRouter.get(
  '/check-name',
  validate(checkNameSchema, 'query'),
  checkName,
);
organizationRouter.post(
  '/',
  validate(createOrganizationSchema),
  createOrganization,
);
