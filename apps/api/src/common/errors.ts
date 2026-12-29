import { HttpException } from '@nestjs/common';

/** Error with a stable code. Messages must never contain restricted values (TechSpec 6.3). */
export class AppError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
  ) {
    super(message, status);
  }
}

export const Errors = {
  unauthenticated: () => new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue'),
  forbidden: (message = 'You do not have access to this') => new AppError(403, 'FORBIDDEN', message),
  /** Signed in with an Admin's starting password; the web app sends the person to /change-password. */
  passwordChangeRequired: () => new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Change your password to continue'),
  /** Wrong email or password, or too many tries. One message either way, so it does not show which emails exist. */
  badLogin: (message = 'Email or password is wrong') => new AppError(401, 'BAD_LOGIN', message),
  notFound: (what = 'Record') => new AppError(404, 'NOT_FOUND', `${what} not found`),
  conflict: (message: string) => new AppError(409, 'CONFLICT', message),
  /** Allowed once the person says yes: the web app asks and sends the request again. */
  needsYes: (code: 'ALREADY_SENT' | 'SAME_SUBJECT', message: string) => new AppError(409, code, message),
  validation: (message: string) => new AppError(400, 'VALIDATION_FAILED', message),
  invalidState: (message: string) => new AppError(422, 'INVALID_STATE', message),
};
