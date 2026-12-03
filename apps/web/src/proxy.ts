import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_CENTRAL_ROUTE_HEADER,
  shouldBypassTenantResolution,
} from "./lib/auth-central-host.mjs";
import { decideProxyRefusal } from "./lib/proxy-refusal.mjs";
import {
  getRootSiteRewritePath,
  isRootSiteHost,
  ROOT_SITE_ROUTE_HEADER,
} from "./lib/root-site.mjs";
import { decideLegalPublisherRefusal, LEGAL_PUBLISHER } from "./lib/site-legal.mjs";

export function proxy(request: NextRequest) {
  // Mise en ligne bloquée tant que l'éditeur légal n'est pas rempli (accord du 29/11).
  const legalRefusal = decideLegalPublisherRefusal(process.env.NODE_ENV, LEGAL_PUBLISHER);
  if (legalRefusal !== null) {
    return new NextResponse(null, { status: legalRefusal, headers: { "Cache-Control": "no-store" } });
  }

  // Refus sans base : 404 pour un hôte mal formé.
  const refusal = decideProxyRefusal({
    host: request.headers.get("host"),
    pathname: request.nextUrl.pathname,
    rootDomain: process.env.ROOT_DOMAIN,
    authCentralHost: process.env.AUTH_CENTRAL_HOST,
  });
  if (refusal !== null) {
    return new NextResponse(null, { status: refusal, headers: { "Cache-Control": "no-store" } });
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(AUTH_CENTRAL_ROUTE_HEADER);
  requestHeaders.delete(ROOT_SITE_ROUTE_HEADER);

  if (
    shouldBypassTenantResolution(
      request.headers.get("host"),
      request.nextUrl.pathname,
      process.env.AUTH_CENTRAL_HOST,
    )
  ) {
    requestHeaders.set(AUTH_CENTRAL_ROUTE_HEADER, "1");
  } else if (isRootSiteHost(request.headers.get("host"), process.env.ROOT_DOMAIN)) {
    // Domaine racine : vitrine et pages légales seules ; les autres chemins restent « Adresse inconnue ».
    const rewritePath = getRootSiteRewritePath(request.nextUrl.pathname);
    if (rewritePath !== null) {
      requestHeaders.set(ROOT_SITE_ROUTE_HEADER, "1");
      const rewriteUrl = request.nextUrl.clone();
      rewriteUrl.pathname = rewritePath;
      return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
    }
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/).*)"],
};
