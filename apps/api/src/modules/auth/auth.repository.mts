import type { Pool } from 'pg';

export type UserRole = 'user' | 'admin';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  created_at: Date;
}

export type PublicUser = Pick<UserRecord, 'id' | 'name' | 'email' | 'role'>;

export class AuthRepository {
  constructor(private readonly pool: Pool) {}

  async createUser(name: string, email: string, passwordHash: string): Promise<UserRecord> {
    const result = await this.pool.query<UserRecord>(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, password_hash, role, created_at`,
      [name, email, passwordHash],
    );
    return result.rows[0];
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const result = await this.pool.query<UserRecord>(
      'SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = $1',
      [email],
    );
    return result.rows[0] ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const result = await this.pool.query<UserRecord>(
      'SELECT id, name, email, password_hash, role, created_at FROM users WHERE id = $1',
      [id],
    );
    return result.rows[0] ?? null;
  }
}

export function publicUser(user: UserRecord): PublicUser {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
