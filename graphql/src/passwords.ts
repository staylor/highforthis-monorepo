import bcrypt from 'bcryptjs';

// How many rounds a hash takes, which UNKNOWN_USER_HASH has too
const SALT_ROUNDS = 10;

/** The fewest characters a password can have, wherever it's set */
export const MINIMUM_PASSWORD_LENGTH = 12;

/** The most UTF-8 bytes bcrypt hashes before ignoring the rest */
export const MAXIMUM_PASSWORD_BYTES = 72;

// Compared against when no user has the email, so an unknown email takes as long as a wrong password
const UNKNOWN_USER_HASH = '$2b$10$UB2COKhs.EjDJdDhQtWeAuESCXrYjeG1omp5MA/WQvUjOHq7XmL9C';

/** The hash a user's password is saved as */
export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Whether the password is the one a user's hash was made from. Without a user, it's compared with
 * a hash of nothing anyone could type, so the answer, always false, takes as long.
 */
export function passwordMatches(password: string, hash: string | undefined): Promise<boolean> {
  return bcrypt.compare(password, hash ?? UNKNOWN_USER_HASH);
}
