import { pool } from './db';
import { Request } from 'express';
export async function audit(req: Request, action: string, resourceType: string, resourceId?: string, metadata: object = {}) {
  await pool.query(
    'INSERT INTO audit_logs(actor_id, action, resource_type, resource_id, request_id, metadata) VALUES($1,$2,$3,$4,$5,$6)',
    [req.user?.id || null, action, resourceType, resourceId || null, req.requestId || null, JSON.stringify(metadata)]
  );
}
