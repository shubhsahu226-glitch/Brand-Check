const { Resend } = require('resend');
const pino = require('pino');

const defaultLogger = pino({
  level:
    process.env.NODE_ENV === 'test'
      ? 'silent'
      : process.env.LOG_LEVEL || 'info',
});

const RESEND_FACTORY_SYMBOL = Symbol.for('brandcheck.resendFactory');

function getResendFactory() {
  return globalThis[RESEND_FACTORY_SYMBOL] || ((apiKey) => new Resend(apiKey));
}

function setResendFactory(factory) {
  if (factory) {
    globalThis[RESEND_FACTORY_SYMBOL] = factory;
  } else {
    delete globalThis[RESEND_FACTORY_SYMBOL];
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendInvitationEmail({
  to,
  workspaceName,
  inviterName,
  role,
  inviteLink,
  expiresAt,
  logger = defaultLogger,
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const reason = 'RESEND_API_KEY is not configured';
    logger.warn(
      { to, workspaceName, role, messageId: null, reason },
      'Invitation email could not be sent'
    );
    return { state: 'failed', reason };
  }

  const from =
    process.env.MAIL_FROM ||
    process.env.EMAIL_FROM ||
    'BrandCheck <onboarding@resend.dev>';
  const safeWorkspace = escapeHtml(workspaceName || 'BrandCheck Workspace');
  const safeInviter = escapeHtml(inviterName || 'a workspace admin');
  const safeRole = escapeHtml(role);
  const safeLink = escapeHtml(inviteLink);
  const expiryText = expiresAt
    ? new Date(expiresAt).toUTCString()
    : '7 days from issue';

  const subject = `You've been invited to join ${workspaceName || 'BrandCheck Workspace'} on BrandCheck`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f140f;">
      <h2 style="margin-bottom: 16px;">Join ${safeWorkspace} on BrandCheck</h2>
      <p style="color: #334155; font-size: 15px; line-height: 24px;">
        <strong>${safeInviter}</strong> invited you to join <strong>${safeWorkspace}</strong> as a <strong>${safeRole}</strong>.
      </p>
      <div style="margin: 28px 0;">
        <a href="${safeLink}" style="background-color: #0f140f; color: #d4ff32; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: 700; display: inline-block;">
          Accept Invitation
        </a>
      </div>
      <p style="color: #64748b; font-size: 13px; line-height: 20px;">
        Or copy and paste this URL into your browser:<br />
        <a href="${safeLink}" style="color: #0f140f;">${safeLink}</a>
      </p>
      <p style="color: #64748b; font-size: 12px; margin-top: 28px;">
        Expires on: ${escapeHtml(expiryText)}. If you were not expecting this invitation, you can safely ignore this email.
      </p>
    </div>
  `;
  const text = `${inviterName || 'A workspace admin'} invited you to join ${workspaceName || 'BrandCheck Workspace'} as a ${role}.\n\nAccept invitation: ${inviteLink}\n\nExpires on: ${expiryText}`;

  try {
    const client = getResendFactory()(apiKey.trim());
    const result = await client.emails.send({
      from,
      to,
      subject,
      html,
      text,
    });

    if (result?.error) {
      const rawMessage = result.error.message || '';
      const reason = rawMessage.toLowerCase().includes('only send testing emails')
        ? 'Sender domain not verified for external recipients'
        : rawMessage || 'Resend rejected the invitation email';
      const messageId = result?.data?.id || null;
      logger.error(
        {
          to,
          workspaceName,
          role,
          messageId,
          resendError: {
            name: result.error.name,
            message: result.error.message,
            statusCode: result.error.statusCode,
          },
        },
        'Failed to send invitation email via Resend'
      );
      return { state: 'failed', reason };
    }

    const messageId = result?.data?.id || result?.id || null;
    logger.info(
      { to, workspaceName, role, messageId },
      'Invitation email sent via Resend'
    );
    return { state: 'sent', messageId };
  } catch (error) {
    const reason = error?.message || 'Email delivery failed';
    logger.error(
      {
        to,
        workspaceName,
        role,
        messageId: null,
        resendError: {
          name: error?.name,
          message: error?.message,
        },
      },
      'Failed to send invitation email via Resend'
    );
    return { state: 'failed', reason };
  }
}

module.exports = {
  sendInvitationEmail,
  setResendFactory,
};
