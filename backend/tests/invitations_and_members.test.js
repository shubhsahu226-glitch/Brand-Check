import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
  vi,
} from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { setTimeout as delay } from 'node:timers/promises';
import app from '../src/app';
import prisma from '../src/lib/prisma';
import { hashToken } from '../src/lib/tokens';
import { setResendFactory } from '../src/lib/email';
import { createInvitationLimiter } from '../src/routes/invitationRoutes';

describe('Invitations & Members Endpoints', () => {
  const uniqueId = Date.now();
  const originalResendKey = process.env.RESEND_API_KEY;
  const originalMailFrom = process.env.MAIL_FROM;
  const originalFrontendUrl = process.env.FRONTEND_URL;
  const originalNodeEnv = process.env.NODE_ENV;

  let adminAUser, adminAToken, workspaceA;
  let creatorAUser, creatorAToken;
  let adminBUser, adminBToken;

  const cleanupTestData = async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        // Run sequentially because TEST_DATABASE_URL may enforce connection_limit=1
        await prisma.user.deleteMany({
          where: { email: { contains: 'step6-' } },
        });
        await prisma.workspace.deleteMany({
          where: { name: { contains: 'Step6-WS-' } },
        });
        return;
      } catch (err) {
        if (attempt === 3) throw err;
        await prisma.$disconnect().catch(() => {});
        await delay(2500);
      }
    }
  };

  beforeAll(async () => {
    await cleanupTestData();

    const signupARes = await request(app).post('/api/auth/signup').send({
      name: 'Admin A User',
      email: `step6-admin-a-${uniqueId}@brandcheck.io`,
      password: 'AdminPassword123!',
      workspaceName: `Step6-WS-A-${uniqueId}`,
    });
    expect(signupARes.status).toBe(201);
    adminAUser = signupARes.body.user;
    adminAToken = signupARes.body.accessToken;
    workspaceA = signupARes.body.workspace;

    const signupBRes = await request(app).post('/api/auth/signup').send({
      name: 'Admin B User',
      email: `step6-admin-b-${uniqueId}@brandcheck.io`,
      password: 'AdminPassword123!',
      workspaceName: `Step6-WS-B-${uniqueId}`,
    });
    expect(signupBRes.status).toBe(201);
    adminBUser = signupBRes.body.user;
    adminBToken = signupBRes.body.accessToken;

    creatorAUser = await prisma.user.create({
      data: {
        name: 'Creator A User',
        email: `step6-creator-a-${uniqueId}@brandcheck.io`,
        passwordHash: await bcrypt.hash('CreatorPass123!', 12),
      },
    });
    await prisma.membership.create({
      data: {
        userId: creatorAUser.id,
        workspaceId: workspaceA.id,
        role: 'CREATOR',
      },
    });

    const loginCreatorRes = await request(app).post('/api/auth/login').send({
      email: creatorAUser.email,
      password: 'CreatorPass123!',
    });
    creatorAToken = loginCreatorRes.body.accessToken;
  }, 60000);

  afterEach(() => {
    setResendFactory(null);
    if (originalResendKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = originalResendKey;
    }
    if (originalMailFrom === undefined) {
      delete process.env.MAIL_FROM;
    } else {
      process.env.MAIL_FROM = originalMailFrom;
    }
    if (originalFrontendUrl === undefined) {
      delete process.env.FRONTEND_URL;
    } else {
      process.env.FRONTEND_URL = originalFrontendUrl;
    }
    process.env.NODE_ENV = originalNodeEnv;
  });

  afterAll(async () => {
    await cleanupTestData();
  }, 60000);

  describe('POST /api/invitations', () => {
    it('always returns inviteLink & emailStatus "sent" via mocked Resend, even in production, and writes AuditEvent', async () => {
      process.env.NODE_ENV = 'production';
      process.env.RESEND_API_KEY = 're_test_mock_key';
      process.env.MAIL_FROM = 'BrandCheck <noreply@brandcheck.example>';
      process.env.FRONTEND_URL = 'https://brandcheck.example';

      const sendMock = vi.fn().mockResolvedValue({
        data: { id: 're_msg_12345' },
        error: null,
      });
      setResendFactory(() => ({ emails: { send: sendMock } }));

      const inviteEmail = `step6-invited-creator-${uniqueId}@brandcheck.io`;
      const res = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          email: inviteEmail,
          role: 'CREATOR',
        });

      expect(res.status).toBe(201);
      expect(res.body.invitation).toBeDefined();
      expect(res.body.invitation.email).toBe(inviteEmail);
      expect(res.body.invitation.role).toBe('CREATOR');
      expect(res.body.invitation.tokenHash).toBeUndefined();

      expect(res.body.inviteLink).toBeDefined();
      expect(res.body.inviteLink.startsWith('https://brandcheck.example/accept-invitation?token=')).toBe(true);
      expect(res.body.emailStatus).toEqual({
        state: 'sent',
        messageId: 're_msg_12345',
      });

      // Verify Resend received workspace name, inviter name, role, link, and expiry
      expect(sendMock).toHaveBeenCalledTimes(1);
      const emailArgs = sendMock.mock.calls[0][0];
      expect(emailArgs.from).toBe('BrandCheck <noreply@brandcheck.example>');
      expect(emailArgs.to).toBe(inviteEmail);
      expect(emailArgs.html).toContain(workspaceA.name);
      expect(emailArgs.html).toContain('Admin A User');
      expect(emailArgs.html).toContain('CREATOR');
      expect(emailArgs.html).toContain(res.body.inviteLink);
      expect(emailArgs.html).toContain('Expires on:');

      // Verify 32-byte raw token is stored only as sha256 hash
      const rawToken = new URL(res.body.inviteLink).searchParams.get('token');
      expect(rawToken).toHaveLength(64);
      const dbInvite = await prisma.invitation.findUnique({
        where: { tokenHash: hashToken(rawToken) },
      });
      expect(dbInvite).not.toBeNull();
      expect(dbInvite.email).toBe(inviteEmail);
      expect(dbInvite.workspaceId).toBe(workspaceA.id);

      // Verify AuditEvent invitation.created was written
      const createdAudit = await prisma.auditEvent.findFirst({
        where: {
          workspaceId: workspaceA.id,
          entityId: dbInvite.id,
          action: 'invitation.created',
        },
      });
      expect(createdAudit).not.toBeNull();
      expect(createdAudit.actorId).toBe(adminAUser.id);
    });

    it('still returns inviteLink and emailStatus "failed" when Resend fails, keeping invitation valid', async () => {
      process.env.RESEND_API_KEY = 're_test_mock_fail';
      process.env.FRONTEND_URL = 'http://localhost:5173';

      const sendMock = vi.fn().mockResolvedValue({
        data: null,
        error: {
          name: 'validation_error',
          message: 'Domain is not verified',
          statusCode: 403,
        },
      });
      setResendFactory(() => ({ emails: { send: sendMock } }));

      const inviteEmail = `step6-resend-fail-${uniqueId}@brandcheck.io`;
      const res = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          email: inviteEmail,
          role: 'REVIEWER',
        });

      expect(res.status).toBe(201);
      expect(res.body.inviteLink).toContain('/accept-invitation?token=');
      expect(res.body.emailStatus).toEqual({
        state: 'failed',
        reason: 'Domain is not verified',
      });

      const rawToken = new URL(res.body.inviteLink).searchParams.get('token');
      const dbInvite = await prisma.invitation.findUnique({
        where: { tokenHash: hashToken(rawToken) },
      });
      expect(dbInvite).not.toBeNull();
      expect(dbInvite.acceptedAt).toBeNull();
    });

    it('sanitizes Resend testing-mode error reason while keeping invitation valid', async () => {
      process.env.RESEND_API_KEY = 're_test_mock_sandbox';
      const sendMock = vi.fn().mockResolvedValue({
        data: null,
        error: {
          name: 'validation_error',
          message:
            'You can only send testing emails to your own email address (owner@example.com). To send emails to other recipients, please verify a domain at resend.com/domains.',
          statusCode: 403,
        },
      });
      setResendFactory(() => ({ emails: { send: sendMock } }));

      const inviteEmail = `step6-resend-sandbox-${uniqueId}@brandcheck.io`;
      const res = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          email: inviteEmail,
          role: 'CREATOR',
        });

      expect(res.status).toBe(201);
      expect(res.body.inviteLink).toContain('/accept-invitation?token=');
      expect(res.body.emailStatus).toEqual({
        state: 'failed',
        reason: 'Sender domain not verified for external recipients',
      });
    });

    it('still returns inviteLink and emailStatus "failed" when RESEND_API_KEY is missing', async () => {
      delete process.env.RESEND_API_KEY;

      const inviteEmail = `step6-no-key-${uniqueId}@brandcheck.io`;
      const res = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          email: inviteEmail,
          role: 'CREATOR',
        });

      expect(res.status).toBe(201);
      expect(res.body.inviteLink).toContain('/accept-invitation?token=');
      expect(res.body.emailStatus.state).toBe('failed');
      expect(res.body.emailStatus.reason).toBeTruthy();
    });

    it('CREATOR role is denied 403 FORBIDDEN when attempting to create invitation', async () => {
      const res = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          email: `step6-unauthorized-${uniqueId}@brandcheck.io`,
          role: 'REVIEWER',
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('rejects invitation creation if email is already a member with 409 CONFLICT', async () => {
      const res = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          email: creatorAUser.email,
          role: 'CREATOR',
        });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: {
          code: 'CONFLICT',
          message: 'User is already a member of this workspace',
        },
      });
    });

    it('replaces previous pending invitation if re-invited', async () => {
      delete process.env.RESEND_API_KEY;
      const targetEmail = `step6-reinvite-${uniqueId}@brandcheck.io`;

      const res1 = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({ email: targetEmail, role: 'CREATOR' });
      expect(res1.status).toBe(201);

      const res2 = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({ email: targetEmail, role: 'REVIEWER' });
      expect(res2.status).toBe(201);

      const activeInvites = await prisma.invitation.findMany({
        where: { email: targetEmail, workspaceId: workspaceA.id, acceptedAt: null },
      });
      expect(activeInvites).toHaveLength(1);
      expect(activeInvites[0].role).toBe('REVIEWER');
    });
  });

  describe('GET /api/invitations & Multi-Tenant Isolation', () => {
    it('Workspace B invitations cannot be seen by Workspace A Admin', async () => {
      delete process.env.RESEND_API_KEY;
      const resB = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminBToken}`)
        .send({
          email: `step6-ws-b-invite-${uniqueId}@brandcheck.io`,
          role: 'REVIEWER',
        });
      expect(resB.status).toBe(201);

      const resA = await request(app)
        .get('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`);

      expect(resA.status).toBe(200);
      expect(Array.isArray(resA.body)).toBe(true);

      const hasWorkspaceBInvite = resA.body.some(
        (inv) => inv.email === `step6-ws-b-invite-${uniqueId}@brandcheck.io`
      );
      expect(hasWorkspaceBInvite).toBe(false);

      for (const inv of resA.body) {
        expect(inv.tokenHash).toBeUndefined();
      }
    });

    it('Non-admin is denied 403 on GET /api/invitations', async () => {
      const res = await request(app)
        .get('/api/invitations')
        .set('Authorization', `Bearer ${creatorAToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('GET /api/invitations/preview & POST /api/invitations/accept', () => {
    it('preview returns only workspaceName, role, email; accept joins Admin workspace without creating a new workspace and writes AuditEvent', async () => {
      delete process.env.RESEND_API_KEY;
      const inviteEmail = `step6-accept-new-${uniqueId}@brandcheck.io`;
      const inviteRes = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          email: inviteEmail,
          role: 'REVIEWER',
        });
      expect(inviteRes.status).toBe(201);
      const rawToken = new URL(inviteRes.body.inviteLink).searchParams.get('token');

      // Preview endpoint returns ONLY workspaceName, role, email
      const previewRes = await request(app).get(
        `/api/invitations/preview?token=${encodeURIComponent(rawToken)}`
      );
      expect(previewRes.status).toBe(200);
      expect(Object.keys(previewRes.body).sort()).toEqual([
        'email',
        'role',
        'workspaceName',
      ]);
      expect(previewRes.body).toEqual({
        workspaceName: workspaceA.name,
        role: 'REVIEWER',
        email: inviteEmail,
      });

      const workspaceCountBefore = await prisma.workspace.count();

      const acceptRes = await request(app)
        .post('/api/invitations/accept')
        .send({
          token: rawToken,
          name: 'Newly Invited Reviewer',
          password: 'SecurePassword123!',
        });

      expect(acceptRes.status).toBe(200);
      expect(acceptRes.body.user.email).toBe(inviteEmail);
      expect(acceptRes.body.user.name).toBe('Newly Invited Reviewer');
      expect(acceptRes.body.workspace.id).toBe(workspaceA.id);
      expect(acceptRes.body.workspace.role).toBe('REVIEWER');
      expect(typeof acceptRes.body.accessToken).toBe('string');

      // No new workspace row may be created
      const workspaceCountAfter = await prisma.workspace.count();
      expect(workspaceCountAfter).toBe(workspaceCountBefore);

      // Check httpOnly refresh cookie
      const cookies = acceptRes.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const refreshCookieHeader = cookies.find((c) =>
        c.startsWith('refreshToken=')
      );
      expect(refreshCookieHeader).toBeDefined();
      expect(refreshCookieHeader).toContain('Path=/api/auth');
      expect(refreshCookieHeader).toContain('HttpOnly');

      // Verify invitation accepted in DB
      const tokenHash = hashToken(rawToken);
      const dbInvite = await prisma.invitation.findUnique({
        where: { tokenHash },
      });
      expect(dbInvite.acceptedAt).not.toBeNull();

      // Verify membership belongs to Admin's workspace
      const dbMembership = await prisma.membership.findFirst({
        where: {
          user: { email: inviteEmail },
          workspaceId: workspaceA.id,
        },
      });
      expect(dbMembership).not.toBeNull();
      expect(dbMembership.role).toBe('REVIEWER');

      // Verify password hashed with bcrypt cost 12
      const dbUser = await prisma.user.findUnique({
        where: { email: inviteEmail },
      });
      expect(
        dbUser.passwordHash.startsWith('$2a$12$') ||
          dbUser.passwordHash.startsWith('$2b$12$')
      ).toBe(true);

      // Verify AuditEvent invitation.accepted was written
      const acceptedAudit = await prisma.auditEvent.findFirst({
        where: {
          workspaceId: workspaceA.id,
          entityId: dbInvite.id,
          action: 'invitation.accepted',
        },
      });
      expect(acceptedAudit).not.toBeNull();
      expect(acceptedAudit.actorId).toBe(dbUser.id);

      // Preview on used token returns generic 404
      const usedPreviewRes = await request(app).get(
        `/api/invitations/preview?token=${encodeURIComponent(rawToken)}`
      );
      expect(usedPreviewRes.status).toBe(404);
      expect(usedPreviewRes.body.error.code).toBe('NOT_FOUND');
    });

    it('rejects reuse of accepted invitation with 409 CONFLICT', async () => {
      delete process.env.RESEND_API_KEY;
      const inviteEmail = `step6-accept-reuse-${uniqueId}@brandcheck.io`;
      const inviteRes = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          email: inviteEmail,
          role: 'CREATOR',
        });
      const rawToken = new URL(inviteRes.body.inviteLink).searchParams.get('token');

      const firstRes = await request(app)
        .post('/api/invitations/accept')
        .send({
          token: rawToken,
          name: 'First User',
          password: 'Password123!',
        });
      expect(firstRes.status).toBe(200);

      const secondRes = await request(app)
        .post('/api/invitations/accept')
        .send({
          token: rawToken,
          name: 'Replay Attempt',
          password: 'Password123!',
        });
      expect(secondRes.status).toBe(409);
      expect(secondRes.body).toEqual({
        error: {
          code: 'CONFLICT',
          message: 'Invitation has already been accepted',
        },
      });
    });

    it('rejects expired invitation on accept (400) and preview (generic 404)', async () => {
      const rawToken = 'expired-token-raw-test-' + uniqueId;
      const tokenHash = hashToken(rawToken);

      await prisma.invitation.create({
        data: {
          workspaceId: workspaceA.id,
          email: `step6-expired-${uniqueId}@brandcheck.io`,
          role: 'CREATOR',
          tokenHash,
          expiresAt: new Date(Date.now() - 10000),
        },
      });

      const previewRes = await request(app).get(
        `/api/invitations/preview?token=${encodeURIComponent(rawToken)}`
      );
      expect(previewRes.status).toBe(404);
      expect(previewRes.body.error.code).toBe('NOT_FOUND');

      const acceptRes = await request(app)
        .post('/api/invitations/accept')
        .send({
          token: rawToken,
          name: 'Expired Test',
          password: 'Password123!',
        });

      expect(acceptRes.status).toBe(400);
      expect(acceptRes.body).toEqual({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invitation has expired',
        },
      });
    });

    it('rejects non-existent token with generic 404 on preview and 404 on accept', async () => {
      const previewRes = await request(app).get(
        '/api/invitations/preview?token=non-existent-token-xyz-12345'
      );
      expect(previewRes.status).toBe(404);
      expect(previewRes.body.error.code).toBe('NOT_FOUND');

      const res = await request(app)
        .post('/api/invitations/accept')
        .send({
          token: 'non-existent-token-xyz-12345',
          name: 'Ghost User',
          password: 'Password123!',
        });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: {
          code: 'NOT_FOUND',
          message: 'Invitation not found or invalid',
        },
      });
    });

    it('returns 409 CONFLICT if invited email already has an account instead of creating a duplicate', async () => {
      delete process.env.RESEND_API_KEY;
      const inviteRes = await request(app)
        .post('/api/invitations')
        .set('Authorization', `Bearer ${adminBToken}`)
        .send({
          email: adminAUser.email,
          role: 'REVIEWER',
        });
      expect(inviteRes.status).toBe(201);
      const rawToken = new URL(inviteRes.body.inviteLink).searchParams.get('token');

      const userCountBefore = await prisma.user.count({
        where: { email: adminAUser.email },
      });

      const acceptRes = await request(app)
        .post('/api/invitations/accept')
        .send({
          token: rawToken,
          name: 'Duplicate Attempt',
          password: 'AdminPassword123!',
        });

      expect(acceptRes.status).toBe(409);
      expect(acceptRes.body.error.code).toBe('CONFLICT');

      const userCountAfter = await prisma.user.count({
        where: { email: adminAUser.email },
      });
      expect(userCountAfter).toBe(userCountBefore);
    });
  });

  describe('Strict Rate Limit on Invitation Routes', () => {
    it('enforces 10 requests per 15 minutes per IP and returns 429 RATE_LIMITED on the 11th request', async () => {
      const rateLimitedApp = express();
      rateLimitedApp.use('/api/invitations', createInvitationLimiter(10), (_req, res) => {
        res.status(200).json({ ok: true });
      });

      for (let i = 0; i < 10; i++) {
        const res = await request(rateLimitedApp).get('/api/invitations/preview');
        expect(res.status).toBe(200);
      }

      const blockedRes = await request(rateLimitedApp).get('/api/invitations/preview');
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body).toEqual({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many invitation requests, please try again later',
        },
      });
    });
  });

  describe('GET /api/members', () => {
    it('Admin A retrieves members of Workspace A with user details', async () => {
      const res = await request(app)
        .get('/api/members')
        .set('Authorization', `Bearer ${adminAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(2);

      const member = res.body.find((m) => m.user.email === adminAUser.email);
      expect(member).toBeDefined();
      expect(member.role).toBe('ADMIN');
      expect(member.user.name).toBe(adminAUser.name);
      expect(member.user.passwordHash).toBeUndefined();
    });

    it('Multi-tenant check: Admin A cannot see members of Workspace B', async () => {
      const res = await request(app)
        .get('/api/members')
        .set('Authorization', `Bearer ${adminAToken}`);

      const hasAdminB = res.body.some(
        (m) => m.user.email === adminBUser.email
      );
      expect(hasAdminB).toBe(false);
    });

    it('Non-admin caller is denied 403 on GET /api/members', async () => {
      const res = await request(app)
        .get('/api/members')
        .set('Authorization', `Bearer ${creatorAToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });
});
