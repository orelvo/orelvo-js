import { generateKeyPairSync } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import pkg from '../package.json';
import { Jwt } from './jwt';

const delay = async (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
describe('helpers jwt test', () => {
  const jwt1 = Jwt.initial('secret1');
  const jwt2 = Jwt.initial('secret2');

  describe('verifyToken', () => {
    const payload1 = { id: 1 };
    // Two tokens, deliberately not one. `exp` has second granularity, so a
    // token minted with `expiresIn: 1` can be as little as a few milliseconds
    // from expiry — asserting it is *still valid* after the preceding tests
    // have run is a race the suite loses on a slow runner.
    const shortLivedToken = jwt1.createToken(payload1, { expiresIn: 1 });
    const longLivedToken = jwt1.createToken(payload1, { expiresIn: 3600 });
    const token1 = jwt1.createToken({ id: 1 });
    describe('jwt1 verify token1', () => {
      it('set same subject return success true', () => {
        const tokenSubject = jwt1.createToken({ id: 1 }, { subject: 'test' });
        const result = jwt1.verifyToken(tokenSubject, { subject: 'test' });
        expect(result.success).toBeTruthy();
      });
      it('set deference subject return success false', () => {
        const tokenSubject = jwt1.createToken({ id: 1 }, { subject: 'test' });
        const result = jwt1.verifyToken(tokenSubject, { subject: 'test2' });
        expect(result.success).toBeFalsy();
        expect(result.err).toHaveProperty('name', 'JsonWebTokenError');
        expect(result.errMsg).toContain('jwt subject invalid');
        expect(result.errMsg).toContain('expected: test2');
      });

      it('unexpired token should return success true', () => {
        const result = jwt1.verifyToken(longLivedToken);
        expect(result.success).toBeTruthy();
      });

      it('expired token should return success false', async () => {
        await delay(1200);
        const result = jwt1.verifyToken(shortLivedToken);
        expect(result.success).toBeFalsy();
      });
      it('expired token should return err property TokenExpiredError', async () => {
        await delay(1200);
        const result = jwt1.verifyToken(shortLivedToken);
        expect(result.err).toHaveProperty('name', 'TokenExpiredError');
      });

      it('should return success true', () => {
        const result = jwt1.verifyToken(token1);
        expect(result.success).toBeTruthy();
      });
    });

    describe('jwt2 verify token1', () => {
      // These assert the *secret* mismatch, so they take the long-lived token:
      // an expired one would fail for two reasons at once.
      it('jwt2 should return success false', () => {
        const result = jwt2.verifyToken(longLivedToken);
        expect(result.success).toBeFalsy();
      });
      it('jwt2 should return jwt1 payload', () => {
        const result = jwt2.verifyToken(longLivedToken);
        expect(result.payload).toMatchObject(payload1);
      });
    });
  });

  describe('decodeToken', () => {
    it('jwt1 outer token, should return payload', () => {
      const token = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MX0.fhc3wykrAnRpcKApKhXiahxaOe8PSHatad31NuIZ0Zg`;
      const expectPayload = {
        id: 1,
      };
      const result = jwt1.decodeToken(token);
      expect(result).toEqual(expectPayload);
    });
    it('jwt2 outer token, should return payload', () => {
      const token = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MX0.fhc3wykrAnRpcKApKhXiahxaOe8PSHatad31NuIZ0Zg`;
      const expectPayload = {
        id: 1,
      };
      const result = jwt2.decodeToken(token);
      expect(result).toEqual(expectPayload);
    });

    it('returns null for a malformed token', () => {
      expect(jwt1.decodeToken('not-a-jwt')).toBeNull();
    });
  });

  describe('verifyToken on a malformed token', () => {
    const result = jwt1.verifyToken('not-a-jwt');

    it('reports failure', () => {
      expect(result.success).toBe(false);
    });

    it('exposes a null payload when the token cannot be decoded', () => {
      expect(result.payload).toBeNull();
    });

    it('exposes the raw jsonwebtoken error message as a string', () => {
      expect(typeof result.errMsg).toBe('string');
      expect(result.err).toHaveProperty('name', 'JsonWebTokenError');
    });
  });

  describe('decodeComplete', () => {
    it('returns header, payload and signature for a valid token', () => {
      const token = Jwt.initial('secret').createToken({ id: 1 });
      const decoded = Jwt.decodeComplete(token);
      expect(decoded).not.toBeNull();
      expect(decoded?.header).toMatchObject({ alg: 'HS256', typ: 'JWT' });
      expect(decoded?.payload).toMatchObject({ id: 1 });
      expect(typeof decoded?.signature).toBe('string');
    });

    it('returns null for a malformed token', () => {
      expect(Jwt.decodeComplete('not-a-jwt')).toBeNull();
    });
  });

  describe('expiry', () => {
    const lifetime = (token: string) => {
      const { exp, iat } = jwt1.decodeToken(token) as { exp: number; iat: number };
      return exp - iat;
    };

    it('defaults to an hour when the constructor option has no expiresIn', () => {
      const jwt = Jwt.initial('s', { issuer: 'me' });
      expect(lifetime(jwt.createToken({ id: 1 }))).toBe(3600);
      expect(lifetime(jwt.createToken({ id: 1 }, { subject: 'x' }))).toBe(3600);
      expect(jwt.decodeToken(jwt.createToken({ id: 1 }))).toMatchObject({ iss: 'me' });
      expect(lifetime(Jwt.initial('s', {}).createToken({ id: 1 }, {}))).toBe(3600);
    });

    it('treats an undefined expiresIn as not given', () => {
      expect(lifetime(Jwt.initial('s', { expiresIn: undefined }).createToken({ id: 1 }))).toBe(3600);
      expect(lifetime(Jwt.initial('s', { expiresIn: 60 }).createToken({ id: 1 }, { expiresIn: undefined }))).toBe(60);
    });

    it('createToken options win over the constructor options', () => {
      const jwt = Jwt.initial('s', { expiresIn: 60, issuer: 'me' });
      expect(lifetime(jwt.createToken({ id: 1 }))).toBe(60);
      expect(lifetime(jwt.createToken({ id: 1 }, { expiresIn: 30 }))).toBe(30);
      expect(jwt.decodeToken(jwt.createToken({ id: 1 }, { issuer: 'you' }))).toMatchObject({ iss: 'you' });
    });

    it('keeps an exp claim that the payload already has', () => {
      const exp = Math.floor(Date.now() / 1000) + 10;
      expect(jwt1.decodeToken(jwt1.createToken({ id: 1, exp }))).toMatchObject({ exp });
    });

    it('signs a string payload, which cannot carry claims', () => {
      expect(jwt1.decodeToken(jwt1.createToken('hello'))).toBe('hello');
    });
  });

  describe('security', () => {
    const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');

    it('rejects an unsigned token (alg none)', () => {
      const token = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ id: 1 })}.`;
      expect(jwt1.verifyToken(token).success).toBe(false);
      expect(jwt1.verifyToken(token, { algorithms: ['none'] }).success).toBe(false);
    });

    it('rejects a tampered payload', () => {
      const [header, , signature] = jwt1.createToken({ id: 1 }).split('.');
      expect(jwt1.verifyToken(`${header}.${encode({ id: 2 })}.${signature}`).success).toBe(false);
    });

    it('refuses to sign or verify with an empty secret', () => {
      const empty = Jwt.initial('');
      expect(() => empty.createToken({ id: 1 })).toThrow(/secret/);
      expect(empty.verifyToken(jwt1.createToken({ id: 1 })).success).toBe(false);
    });

    it('rejects an HS256 token signed with the RSA public key (algorithm confusion)', () => {
      const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
      const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
      const forged = Jwt.initial(Buffer.from(pem)).createToken({ admin: true });
      expect(Jwt.initial(pem).verifyToken(forged).success).toBe(false);
    });
  });

  describe('package.json', () => {
    it('ships the types that index.d.ts imports, and says it needs Node', () => {
      expect(pkg.dependencies).toHaveProperty('@types/jsonwebtoken');
      expect(pkg).toHaveProperty('engines.node');
    });
  });
});
