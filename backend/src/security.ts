
import jwt, { type SignOptions } from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';

export type Role =
  | 'patient'
  | 'receptionist'
  | 'doctor'
  | 'nurse'
  | 'lab_technician'
  | 'billing_officer'
  | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  patientId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      requestId?: string;
    }
  }
}

export function signToken(user: AuthUser): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 24) {
    throw new Error('JWT_SECRET must contain at least 24 characters');
  }

  const expiresIn = (
    process.env.JWT_EXPIRES_IN || '8h'
  ) as SignOptions['expiresIn'];

  const options: SignOptions = { expiresIn };

  return jwt.sign(user, secret, options);
}

export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');

  if (!token) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Sign in required'
      }
    });
  }

  try {
    req.user = jwt.verify(
      token,
      process.env.JWT_SECRET!
    ) as AuthUser;

    next();
  } catch {
    return res.status(401).json({
      error: {
        code: 'INVALID_TOKEN',
        message: 'Session is invalid or expired'
      }
    });
  }
}

export const allow =
  (...roles: Role[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Insufficient permission'
        }
      });
    }

    next();
  };
