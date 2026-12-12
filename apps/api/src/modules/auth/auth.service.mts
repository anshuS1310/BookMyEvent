import { Algorithm, hash, verify } from '@node-rs/argon2';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { ApiError, isUniqueViolation } from '../../http/errors.mjs';
import { AuthRepository, publicUser, type PublicUser } from './auth.repository.mjs';

const hashOptions = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const dummyHash = hash('no-such-user-password', hashOptions);
const issuer = 'evc-event-counter';
const audience = 'evc-web';

export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly jwtSecret: string,
  ) {}

  async register(input: { name: string; email: string; password: string }): Promise<PublicUser> {
    const passwordHash = await hash(input.password, hashOptions);
    try {
      return publicUser(await this.repository.createUser(input.name, input.email, passwordHash));
    } catch (error) {
      if (isUniqueViolation(error, 'users_email_unique')) {
        throw new ApiError(409, 'DUPLICATE_EMAIL', 'An account with this email already exists.');
      }
      throw error;
    }
  }

  async login(input: { email: string; password: string }): Promise<{ token: string; user: PublicUser }> {
    const user = await this.repository.findByEmail(input.email);
    const passwordMatches = await verify(user?.password_hash ?? await dummyHash, input.password);
    if (!user || !passwordMatches) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const token = jwt.sign({}, this.jwtSecret, {
      subject: user.id,
      algorithm: 'HS256',
      expiresIn: '1h',
      issuer,
      audience,
    });
    return { token, user: publicUser(user) };
  }

  async authenticate(token: string): Promise<PublicUser> {
    let payload: JwtPayload;
    try {
      const verified = jwt.verify(token, this.jwtSecret, { algorithms: ['HS256'], issuer, audience });
      if (typeof verified === 'string') throw new Error('Unexpected JWT payload');
      payload = verified;
    } catch {
      throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in again.');
    }

    if (!payload.sub || typeof payload.sub !== 'string') {
      throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in again.');
    }
    const user = await this.repository.findById(payload.sub);
    if (!user) throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in again.');
    return publicUser(user);
  }
}
