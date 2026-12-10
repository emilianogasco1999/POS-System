import type { NextFunction, Request, Response } from 'express';

declare global {
  namespace Express {
    interface Request {
      tenantId: number;
    }
  }
}

export function resolveTenant(req: Request, _res: Response, next: NextFunction): void {
  const raw = req.header('x-tenant-id');
  const parsed = raw ? Number.parseInt(raw, 10) : 1;
  req.tenantId = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  next();
}
