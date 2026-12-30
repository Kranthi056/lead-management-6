import nodemailer from 'nodemailer';
import { escapeHtml } from '../lib/security.ts';

export interface EmailDeliveryResult {
  status: 'sent' | 'not_configured' | 'failed';
  note: string;
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.SMTP_FROM || '').trim() || 'IAE Lead Desk <noreply@iaeleaddesk.local>';
  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.from);
}

async function sendMail(to: string, subject: string, html: string, text: string): Promise<EmailDeliveryResult> {
  const cfg = getSmtpConfig();
  if (!cfg.host) {
    return {
      status: 'not_configured',
      note: 'SMTP email server is not configured (set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM).',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    });
    await transporter.sendMail({ from: cfg.from, to, subject, html, text });
    return { status: 'sent', note: 'Email accepted by SMTP server.' };
  } catch (err) {
    return {
      status: 'failed',
      note: `SMTP delivery failed: ${(err as Error).message}`,
    };
  }
}

export const emailService = {
  isConfigured: isSmtpConfigured,

  async sendInvitationEmail(params: {
    to: string;
    name: string;
    roleLabel: string;
    inviteUrl: string;
    expiryHours: number;
  }): Promise<EmailDeliveryResult> {
    const safeName = escapeHtml(params.name);
    const safeRole = escapeHtml(params.roleLabel);
    const safeUrl = escapeHtml(params.inviteUrl);
    const subject = 'You are invited to IAE Lead Desk';
    const text = [
      `Hello ${params.name},`,
      '',
      `You have been invited to join IAE Lead Desk as ${params.roleLabel}.`,
      `Activate your account and create your password using this single-use link (valid for ${params.expiryHours} hours):`,
      params.inviteUrl,
      '',
      'If you did not expect this invitation, please ignore this email.',
    ].join('\n');
    const html = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
        <h2 style="margin:0 0 12px;color:#0f172a;font-size:20px;">Welcome to IAE Lead Desk</h2>
        <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">
          Hello <strong>${safeName}</strong>, you have been invited to join IAE Lead Desk with the role <strong>${safeRole}</strong>.
        </p>
        <p style="margin:0 0 20px;color:#334155;font-size:14px;line-height:1.6;">
          Click the button below to verify your invitation and set your own password. This single-use link expires in <strong>${params.expiryHours} hours</strong>.
        </p>
        <p style="margin:0 0 20px;">
          <a href="${safeUrl}" style="display:inline-block;padding:10px 20px;background:#1240e0;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">
            Activate Account
          </a>
        </p>
        <p style="margin:0 0 8px;color:#64748b;font-size:12px;">Or copy this link into your browser:</p>
        <p style="margin:0 0 16px;color:#1240e0;font-size:12px;word-break:break-all;">${safeUrl}</p>
        <p style="margin:0;color:#94a3b8;font-size:11px;">No password is sent via email. If you did not expect this invitation, you can safely ignore this message.</p>
      </div>
    `;
    return sendMail(params.to, subject, html, text);
  },

  async sendPasswordResetEmail(params: {
    to: string;
    name: string;
    resetUrl: string;
    expiryMinutes: number;
  }): Promise<EmailDeliveryResult> {
    const safeName = escapeHtml(params.name);
    const safeUrl = escapeHtml(params.resetUrl);
    const subject = 'Reset your IAE Lead Desk password';
    const text = [
      `Hello ${params.name},`,
      '',
      `A password reset was requested for your IAE Lead Desk account.`,
      `Create a new password using this single-use link (valid for ${params.expiryMinutes} minutes):`,
      params.resetUrl,
      '',
      'If you did not request a password reset, you can safely ignore this email.',
    ].join('\n');
    const html = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
        <h2 style="margin:0 0 12px;color:#0f172a;font-size:20px;">Password Reset Request</h2>
        <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">
          Hello <strong>${safeName}</strong>, we received a request to reset your password for IAE Lead Desk.
        </p>
        <p style="margin:0 0 20px;color:#334155;font-size:14px;line-height:1.6;">
          This single-use link expires in <strong>${params.expiryMinutes} minutes</strong>.
        </p>
        <p style="margin:0 0 20px;">
          <a href="${safeUrl}" style="display:inline-block;padding:10px 20px;background:#1240e0;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">
            Reset Password
          </a>
        </p>
        <p style="margin:0 0 8px;color:#64748b;font-size:12px;">Or copy this link into your browser:</p>
        <p style="margin:0 0 16px;color:#1240e0;font-size:12px;word-break:break-all;">${safeUrl}</p>
        <p style="margin:0;color:#94a3b8;font-size:11px;">If you did not request this reset, please ignore this email.</p>
      </div>
    `;
    return sendMail(params.to, subject, html, text);
  },
};
