import jwt from 'jsonwebtoken';
import type {
  Jwt as DecodedJwt,
  JwtPayload,
  VerifyErrors,
  SignOptions,
  VerifyOptions,
} from 'jsonwebtoken';

// `jsonwebtoken@9` is CJS-only (no `exports`, no ESM named exports), so a
// named `import { sign, ... }` fails under Node/vitest ESM with
// `SyntaxError: Named export 'sign' not found`. Take the default (the CJS
// `module.exports`) and destructure the functions off it instead.
const { sign, verify, decode } = jwt;

/** One hour, in seconds. */
const DEFAULT_EXPIRES_IN = 60 * 60;

export type Secret = string | Buffer;

/** Payload accepted by {@link Jwt.createToken}. Note: a `string`/`Buffer`
 * payload is incompatible with the `expiresIn`/`notBefore`/`audience` claims
 * and `jsonwebtoken` will throw if they are combined. */
export type SignPayload = string | Buffer | object;

/**
 * https://github.com/auth0/node-jsonwebtoken?tab=readme-ov-file#jsonwebtokenerror
 *
 * name: 'JsonWebTokenError'
 * message:
 *  'invalid token' - the header or payload could not be parsed
 *  'jwt malformed' - the token does not have three components (delimited by a .)
 *  'jwt signature is required'
 *  'invalid signature'
 *  'jwt audience invalid. expected: [OPTIONS AUDIENCE]'
 *  'jwt issuer invalid. expected: [OPTIONS ISSUER]'
 *  'jwt id invalid. expected: [OPTIONS JWT ID]'
 *  'jwt subject invalid. expected: [OPTIONS SUBJECT]'
 */
export type JsonWebTokenErrorMessages =
  | 'invalid token'
  | 'jwt malformed'
  | 'jwt signature is required'
  | 'invalid signature'
  | 'jwt audience invalid. expected: [OPTIONS AUDIENCE]'
  | 'jwt issuer invalid. expected: [OPTIONS ISSUER]'
  | 'jwt id invalid. expected: [OPTIONS JWT ID]'
  | 'jwt subject invalid. expected: [OPTIONS SUBJECT]';

/**
 * name: 'NotBeforeError'
 * message: 'jwt not active'
 * date: 2018-10-04T16:10:44.000Z
 */
export type NotBeforeErrorMessages = 'jwt not active';

/**
 * name: 'TokenExpiredError'
 * message: 'jwt expired'
 * expiredAt: [ExpDate]
 */
export type TokenExpiredErrorMessages = 'jwt expired';

/**
 * Result of {@link Jwt.verifyToken}, modelled as a discriminated union on
 * `success`. On failure the token could not be verified, so `payload` is the
 * best-effort decoded value and may be `null` (e.g. for a malformed token).
 *
 * `errMsg` is the raw `Error.message` from `jsonwebtoken`; the documented
 * messages above are a guide, but messages such as audience/issuer/subject
 * errors embed the expected value at runtime, so the type is `string`.
 */
export type VerifyJWTResult<T = JwtPayload> =
  | { success: true; payload: T; err?: undefined; errMsg?: undefined }
  | { success: false; payload: T | null; err: VerifyErrors; errMsg: string };

export class Jwt {
  constructor(
    private secret: Secret,
    private option: SignOptions = {},
  ) {}

  static initial(secret: Secret, option?: SignOptions): Jwt {
    return new Jwt(secret, option);
  }

  /**
   * Full decode (header + payload + signature) WITHOUT verifying the signature.
   * Static because decoding needs no secret. Returns `null` for a malformed
   * token (`jsonwebtoken.decode` returns null rather than throwing).
   */
  static decodeComplete(token: string): DecodedJwt | null {
    return decode(token, { complete: true });
  }

  /**
   * Sign `payload`. `options` win over the constructor options. An object payload
   * without its own `exp` always expires: after `expiresIn`, by default an hour.
   * A `string`/`Buffer` payload cannot carry claims, so it never expires.
   */
  createToken(payload: SignPayload, options: SignOptions = {}): string {
    const merged = { ...this.option, ...options };
    merged.expiresIn = options.expiresIn ?? this.option.expiresIn;
    if (merged.expiresIn === undefined) {
      // jsonwebtoken rejects the key when its value is undefined
      delete merged.expiresIn;
      if (typeof payload === 'object' && !Buffer.isBuffer(payload) && (payload as JwtPayload)?.exp === undefined) {
        merged.expiresIn = DEFAULT_EXPIRES_IN;
      }
    }
    return sign(payload, this.secret, merged);
  }

  decodeToken<T = JwtPayload>(token: string): T | null {
    return decode(token) as T | null;
  }

  verifyToken<T = JwtPayload>(
    token: string,
    option?: VerifyOptions,
  ): VerifyJWTResult<T> {
    try {
      const payload = verify(token, this.secret, option) as T;
      return {
        success: true,
        payload,
      };
    } catch (err) {
      const payload = this.decodeToken<T>(token);
      return {
        success: false,
        payload,
        err: err as VerifyErrors,
        errMsg: (err as Error).message,
      };
    }
  }
}
