import type { NextFunction, Request, Response } from 'express';
import type { Permission } from '@tano/shared';
import { publishHint, type HintType } from '../../application/realtime-events.js';

/** After a write (anything but GET/HEAD/OPTIONS) that succeeded, publishes `type` to `audience`. */
export function hintOnWrite(type: HintType, audience: readonly Permission[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      res.on('finish', () => {
        if (res.statusCode < 400) publishHint({ tenantId: req.tenantId, type, audience, actorId: req.profileId });
      });
    }
    next();
  };
}
