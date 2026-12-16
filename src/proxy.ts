// src/proxy.ts
import { NextRequest, NextResponse } from 'next/server';
import { DBException } from './utils/exceptions/RepoException';
import { authService } from './services/AuthService';
import { hasPermission, PERMISSION, ROLE } from './types/Roles';
import {
  AuthenticationException,
  StaleRefreshException,
} from './utils/exceptions/http/AuthenticationException';

// ============================================
// STEP 1: Define public routes
// ============================================

// Public API routes — no auth needed
const publicApiRoutes = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/verify-reset',

];

// Public frontend pages — no auth needed
const publicPages = [
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
    '/logout',
     '/unauthorized'
];

function isPathUnder(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

function canAccessPage(pathname: string, userRole: ROLE) {
  if (isPathUnder(pathname, '/dashboard')) {
    return userRole === ROLE.ADMIN;
  }

  if (isPathUnder(pathname, '/settings')) {
    return hasPermission(userRole, PERMISSION.READ_APP_SETTINGS);
  }

  if (isPathUnder(pathname, '/suppliers')) {
    return hasPermission(userRole, PERMISSION.READ_ALL_SUPPLIERS);
  }

  if (isPathUnder(pathname, '/products') || isPathUnder(pathname, '/product')) {
    return hasPermission(userRole, PERMISSION.READ_PRODUCT);
  }

  return true;
}

function redirectToUnauthorized(req: NextRequest) {
  return NextResponse.redirect(new URL('/unauthorized', req.url));
}

// ============================================
// MAIN MIDDLEWARE
// ============================================
export async function proxy(req: NextRequest) {
  try {
    const currentPath = req.nextUrl.pathname;

    // ────────────────────────────────────────
    // Skip public API routes
    // ────────────────────────────────────────
    if (
      publicApiRoutes.some(
        (route) => currentPath === route || currentPath.startsWith(`${route}/`)
      )
    ) {
      return NextResponse.next();
    }

    // ────────────────────────────────────────
    // Skip public pages
    // ────────────────────────────────────────
    if (
      publicPages.some(
        (page) => currentPath === page || currentPath.startsWith(`${page}/`)
      )
    ) {
      return NextResponse.next();
    }

    // ────────────────────────────────────────
    // Determine route type
    // ────────────────────────────────────────
    const isApiRoute = currentPath.startsWith('/api/');

    // ────────────────────────────────────────
    // Extract tokens
    // ────────────────────────────────────────
    const authToken = req.cookies.get('auth_token')?.value;
    const refreshToken = req.cookies.get('refresh_token')?.value;

    // ────────────────────────────────────────
    // Try Access Token
    // ────────────────────────────────────────
    if (authToken) {
      try {
        const payload = await authService.validateAccessToken(authToken);

        if (!isApiRoute && !canAccessPage(currentPath, payload.userRole)) {
          return redirectToUnauthorized(req);
        }

        const requestHeaders = new Headers(req.headers);
        requestHeaders.set('x-user-id', payload.userId);
        requestHeaders.set('x-user-role', payload.userRole);

        console.log(`[Middleware] ✅ Access token valid for ${currentPath}`);

        return NextResponse.next({
          request: { headers: requestHeaders },
        });
      } catch (err) {
        if (err instanceof AuthenticationException) {
          console.log('[Middleware] Access token invalid, trying refresh...');
        } else {
          throw err;
        }
      }
    }

    // ────────────────────────────────────────
    // Try Refresh Token
    // ────────────────────────────────────────
    if (refreshToken) {
      try {
        const { newAccessToken, newRefreshToken, payload } = await authService.refresh(refreshToken);

        const requestHeaders = new Headers(req.headers);
        requestHeaders.set('x-user-id', payload.userId);
        requestHeaders.set('x-user-role', payload.userRole);

        const response = !isApiRoute && !canAccessPage(currentPath, payload.userRole)
          ? redirectToUnauthorized(req)
          : NextResponse.next({ request: { headers: requestHeaders } });

        authService.setAccessCookie(response, newAccessToken);
        authService.setRefreshCookie(response, newRefreshToken);

        console.log(`[Middleware] ✅ Tokens refreshed for ${currentPath}`);
        return response;
      } catch (err) {
        if (err instanceof StaleRefreshException) {
          // Another worker won the rotation. Never overwrite its Set-Cookie headers.
          return isApiRoute
            ? NextResponse.json({ success: false, message: 'Session changed. Retry the request.' }, { status: 401 })
            : NextResponse.redirect(new URL('/login', req.url));
        }
        if (!(err instanceof AuthenticationException)) throw err;
      }
    }

    // ────────────────────────────────────────
    // No valid tokens — DIFFERENT behavior
    // ────────────────────────────────────────
    console.log(`[Middleware] ❌ No auth for ${currentPath} (API: ${isApiRoute})`);

    // ═══════ API ROUTE → JSON 401 ═══════
    if (isApiRoute) {
      const response = NextResponse.json(
        {
          success: false,
          message: 'Authentication required',
        },
        { status: 401 }
      );
      authService.clearAuthCookies(response);
      return response;
    }

    // ═══════ FRONTEND PAGE → redirect to /login ═══════
    const loginUrl = new URL('/login', req.url);
    loginUrl.searchParams.set('from', currentPath);
    loginUrl.searchParams.set('message', 'Please login first');

    const response = NextResponse.redirect(loginUrl);
    authService.clearAuthCookies(response);
    return response;

  } catch (err) {
    const unavailable = err instanceof DBException;
    const status = unavailable ? 503 : 500;
    const message = unavailable ? 'Session service temporarily unavailable' : 'Session check failed';
    const headers = { 'Cache-Control': 'no-store' };
    return req.nextUrl.pathname.startsWith('/api/')
      ? NextResponse.json({ success: false, message }, { status, headers })
      : new NextResponse(message, { status, headers });
  }
}

// ============================================
// Matcher — API + protected frontend routes
// ============================================
export const config = {
  matcher: [
    '/api/:path*',
    '/dashboard/:path*',
    '/product/:path*',
    '/products/:path*',
    '/suppliers/:path*',
    '/settings/:path*',
  ],
};
