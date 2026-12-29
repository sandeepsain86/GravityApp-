const AppError = require('../../utils/energy_service/AppError');
const notificationModel = require('../../models/energy_service/notification.model');
const serviceModel = require('../../models/energy_service/customer/service.model');
const repairModel = require('../../models/energy_service/customer/repair.model');
const emailService = require('./email.service');

function present(row) {
  if (row.action === 'customer.job_message.new') {
    const metadata = row.metadata || {};
    return {
      id: row.id,
      action: row.action,
      title: 'New partner message',
      message: metadata.messagePreview
        ? `${metadata.messagePreview}${metadata.messagePreview.length >= 120 ? '…' : ''}`
        : 'Your partner sent a new job message. Open the chat to reply.',
      entityType: row.entity_type || 'service_request',
      entityId: row.entity_id || null,
      createdAt: row.created_at,
      isRead: Boolean(row.read_at),
      jobId: metadata.jobId || null,
      requestId: metadata.requestId || row.entity_id || null,
    };
  }
  if (row.action === 'customer.service.signoff_otp') {
    return {
      id: row.id,
      action: row.action,
      title: 'Customer sign-off OTP',
      message: 'Your sign-off OTP is ready. Share it with the partner after the work is complete.',
      signoffOtp: row.metadata && row.metadata.signoffCode
        ? String(row.metadata.signoffCode)
        : null,
      entityType: row.entity_type || 'service_request',
      entityId: row.entity_id || null,
      createdAt: row.created_at,
      isRead: Boolean(row.read_at),
    };
  }
  const action = String(row.action || 'update')
    .replace(/[._]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return {
    id: row.id,
    action: row.action || 'update',
    title: action,
    message: row.description || 'There is an update to your account.',
    entityType: row.entity_type || null,
    entityId: row.entity_id || null,
    createdAt: row.created_at,
    isRead: Boolean(row.read_at),
  };
}

async function list(user) {
  const [rows, pendingQuotes, pendingRepairs] = await Promise.all([
    notificationModel.listForUser(user.id, user.company_id),
    serviceModel.listPendingMarketplaceQuotesForCompany(user.company_id),
    repairModel.listPendingEstimateTickets(user.company_id),
  ]);
  const quoteNotifications = pendingQuotes.map((quote) => ({
    id: `service-quote:${quote.quote_id}`,
    action: 'customer.service.quote.pending',
    title: 'Estimate awaiting your approval',
    message: `Partner estimate for request ${quote.request_number} · ₹${Number(quote.total_amount || 0).toLocaleString('en-IN')}`,
    entityType: 'service_quote',
    entityId: quote.request_id,
    createdAt: quote.created_at,
    isRead: false,
  }));
  const repairNotifications = pendingRepairs.map((ticket) => {
    let cost = null;
    const remark = String(ticket.latest_remarks || '');
    const prefix = 'GH_REPAIR_METADATA:';
    const start = remark.indexOf(prefix);
    if (start !== -1) {
      try {
        const jsonText = remark.slice(start + prefix.length).split(/\r?\n/, 1)[0].trim();
        const metadata = JSON.parse(jsonText);
        if (Number(metadata.estimatedCost) > 0) cost = Number(metadata.estimatedCost);
      } catch (_error) {
        cost = null;
      }
    }
    return {
      id: `repair-estimate:${ticket.id}`,
      action: 'customer.repair.estimate.pending',
      title: 'Repair estimate awaiting your approval',
      message: cost
        ? `Estimated cost for repair ${ticket.ticket_number} · ₹${cost.toLocaleString('en-IN')}`
        : `A repair estimate is ready for ticket ${ticket.ticket_number}`,
      entityType: 'repair_ticket',
      entityId: ticket.id,
      createdAt: ticket.updated_at,
      isRead: false,
    };
  });
  const notifications = rows.map(present).concat(
    quoteNotifications,
    repairNotifications,
  );
  // Until the email is verified, a standing notification keeps the pending
  // verification in front of the user. It disappears once verified.
  if (user.email && !user.email_verified) {
    const verificationToken = emailService.peekDevVerification(user.email);
    notifications.push({
      id: 'email-verification-pending',
      action: 'user.email_verification_pending',
      title: 'Email verification pending',
      message: verificationToken
        ? `Testing verification code for ${user.email}: ${verificationToken}`
        : `Your email ${user.email} is not verified yet. Open the verification link or request a new code from your profile.`,
      entityType: 'user',
      entityId: user.id,
      createdAt: new Date(0).toISOString(),
      isRead: false,
      status: 'pending',
      verificationToken: verificationToken || null,
    });
  }
  notifications.sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
  return { notifications: notifications.slice(0, 50) };
}

async function markRead(user, notificationId) {
  const row = await notificationModel.markRead(
    user.id,
    notificationId,
    user.company_id,
  );
  if (!row) throw new AppError('Notification not found.', 404, 'NOT_FOUND');
  return { id: row.audit_log_id, isRead: true, readAt: row.read_at };
}

module.exports = { list, markRead };
