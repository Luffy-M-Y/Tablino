export const OAUTH_RETURN_BINDING_COOKIE_NAME: "tablino-oauth-bind";
export const OAUTH_RETURN_BINDING_PATH: "/auth-central";
export const OAUTH_RETURN_BINDING_MAX_AGE_SECONDS: 900;
export const OAUTH_RETURN_BINDING_PARAM: "binding";

export function createOauthReturnBinding(ticket: string, secret: string | undefined): string | null;
export function isOauthReturnBindingValue(value: unknown): value is string;
export function signOauthReturnCode(code: string, binding: string, secret: string | undefined): string | null;
export function verifyOauthReturnCode(input: {
  code: string;
  binding: string | undefined;
  signature: string | null;
  secret: string | undefined;
}): boolean;
export function appendOauthReturnSignature(url: string, signature: string): string | null;
export function getOauthReturnBindingCookieOptions(secure: boolean): {
  httpOnly: true;
  sameSite: "lax";
  path: "/auth-central";
  maxAge: number;
  secure: boolean;
};
export function serializeOauthReturnBindingCookie(value: string, secure: boolean): string;
