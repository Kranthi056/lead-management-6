import { Router } from 'express';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { performanceService } from '../services/performanceService.ts';

export const performanceRouter = Router();

performanceRouter.use(requireAuth);
// SEO Manager denied; Director & Marketing Manager read-ready for future phases
performanceRouter.use(requireRole('super_admin', 'executive', 'director', 'marketing_manager'));

function parseFilters(query: Record<string, any>) {
  return {
    period: typeof query.period === 'string' ? query.period : 'month',
    from: typeof query.from === 'string' ? query.from : undefined,
    to: typeof query.to === 'string' ? query.to : undefined,
    executive: typeof query.executive === 'string' ? query.executive : undefined,
    product: typeof query.product === 'string' ? query.product : undefined,
    campaign: typeof query.campaign === 'string' ? query.campaign : undefined,
    sheetId: typeof query.sheetId === 'string' ? query.sheetId : undefined,
    status: typeof query.status === 'string' ? query.status : undefined,
  };
}

performanceRouter.get('/me', async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const data = await performanceService.compute(parseFilters(req.query), user.name);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

performanceRouter.get(
  '/overview',
  requireRole('super_admin', 'director', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const data = await performanceService.compute(parseFilters(req.query));
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);
