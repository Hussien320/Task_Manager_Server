import { DBException } from '@/utils/exceptions/RepoException';
import { StaleRefreshException } from '@/utils/exceptions/http/AuthenticationException';
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { authService } from '@/services/AuthService';
import { ROLE } from '@/types/Roles';
import { ExpiredTokenException, InvalidTokenException } from '@/utils/exceptions/http/AuthenticationException';

jest.mock('@/services/AuthService', () => ({
  authService: {
    validateAccessToken: jest.fn(),
    refresh: jest.fn(),
    setAccessCookie: jest.fn(),
    setRefreshCookie: jest.fn(),
    clearAuthCookies: jest.fn(),
  },
}));

const mockedAuthService = authService as jest.Mocked<typeof authService>;

function makeAuthenticatedRequest(path: string, role: ROLE) {
  const request = new NextRequest(`http://localhost${path}`);
  request.cookies.set('auth_token', 'valid-token');
  mockedAuthService.validateAccessToken.mockResolvedValue({
    userId: 'user-1',
    userRole: role,
  });
  return request;
}

describe('page role authorization in proxy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('redirects employees away from the admin dashboard', async () => {
    const response = await proxy(
      makeAuthenticatedRequest('/dashboard', ROLE.EMPLOYEE)
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost/unauthorized');
  });

  it('allows employees to access product pages', async () => {
    const response = await proxy(
      makeAuthenticatedRequest('/products', ROLE.EMPLOYEE)
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
  });

  it('allows admins to access the dashboard', async () => {
    const response = await proxy(
      makeAuthenticatedRequest('/dashboard', ROLE.ADMIN)
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
    expect(mockedAuthService.refresh).not.toHaveBeenCalled();
  });
});

describe('session refresh in proxy', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockedAuthService.refresh.mockResolvedValue({
      newAccessToken: 'new-access',
      newRefreshToken: 'new-refresh',
      payload: { userId: 'user-1', userRole: ROLE.ADMIN },
    });
    mockedAuthService.validateAccessToken.mockResolvedValue({
      userId: 'user-1',
      userRole: ROLE.ADMIN,
    });
    mockedAuthService.setAccessCookie.mockImplementation((response, token) => {
      response.cookies.set('auth_token', token);
    });
    mockedAuthService.setRefreshCookie.mockImplementation((response, token) => {
      response.cookies.set('refresh_token', token);
    });
  });

  function makeRefreshRequest(path: string) {
    const request = new NextRequest('http://localhost' + path);
    request.cookies.set('refresh_token', 'old-refresh');
    return request;
  }

  it.each(['expired', 'missing'])('returns both cookies and forwards identity with a %s access token', async (state) => {
    const request = makeRefreshRequest('/api/users');
    if (state === 'expired') {
      request.cookies.set('auth_token', 'expired-access');
      mockedAuthService.validateAccessToken.mockImplementationOnce(() => {
        throw new ExpiredTokenException();
      });
    }

    const response = await proxy(request);
    expect(mockedAuthService.refresh).toHaveBeenCalledWith('old-refresh');
    expect(mockedAuthService.validateAccessToken).toHaveBeenCalledTimes(state === 'expired' ? 1 : 0);
    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-request-x-user-id')).toBe('user-1');
    expect(response.headers.get('x-middleware-request-x-user-role')).toBe(ROLE.ADMIN);
    expect(response.cookies.get('auth_token')?.value).toBe('new-access');
    expect(response.cookies.get('refresh_token')?.value).toBe('new-refresh');
  });

  it('keeps refreshed cookies when redirecting employees away from the dashboard', async () => {
    mockedAuthService.refresh.mockResolvedValueOnce({
      newAccessToken: 'new-access', newRefreshToken: 'new-refresh',
      payload: { userId: 'user-2', userRole: ROLE.EMPLOYEE },
    });
    const response = await proxy(makeRefreshRequest('/dashboard'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost/unauthorized');
    expect(response.cookies.get('auth_token')?.value).toBe('new-access');
    expect(response.cookies.get('refresh_token')?.value).toBe('new-refresh');
  });

  it.each([new InvalidTokenException(), new ExpiredTokenException()])('rejects a failed API refresh with 401 (%s)', async (error) => {
    mockedAuthService.refresh.mockRejectedValue(error);
    const response = await proxy(makeRefreshRequest('/api/users'));
    expect(response.status).toBe(401);
    expect(mockedAuthService.clearAuthCookies).toHaveBeenCalledWith(response);
    expect(mockedAuthService.setAccessCookie).not.toHaveBeenCalled();
    expect(mockedAuthService.setRefreshCookie).not.toHaveBeenCalled();
  });

  it.each(['/api/users', '/products'])('preserves cookies on a stale refresh for %s', async path => {
    mockedAuthService.refresh.mockRejectedValueOnce(new StaleRefreshException());
    const response = await proxy(makeRefreshRequest(path));
    expect(response.status).toBe(path.startsWith('/api/') ? 401 : 307);
    expect(mockedAuthService.clearAuthCookies).not.toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it.each(['/api/users', '/products'])('returns 503 without changing cookies during DB outages on %s', async path => {
    for (const phase of ['access', 'refresh']) {
      const request = makeRefreshRequest(path);
      const error = new DBException('Session lookup', new Error('private detail'));
      if (phase === 'access') {
        request.cookies.set('auth_token', 'valid-access');
        mockedAuthService.validateAccessToken.mockRejectedValueOnce(error);
      } else {
        mockedAuthService.refresh.mockRejectedValueOnce(error);
      }
      const response = await proxy(request);
      expect(response.status).toBe(503);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(await response.text()).not.toContain('private detail');
    }
    expect(mockedAuthService.clearAuthCookies).not.toHaveBeenCalled();
  });

  it('skips refresh when both cookies are present and the access token is valid', async () => {
    const request = makeRefreshRequest('/api/users');
    request.cookies.set('auth_token', 'valid-access');
    expect((await proxy(request)).status).toBe(200);
    expect(mockedAuthService.refresh).not.toHaveBeenCalled();
  });
});
