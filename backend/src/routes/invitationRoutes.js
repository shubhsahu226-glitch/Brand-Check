const express = require('express');
const rateLimit = require('express-rate-limit');
const {
  createInvitation,
  getInvitations,
  previewInvitation,
  inspectInvitation,
  acceptInvitation,
} = require('../controllers/invitationController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

function createInvitationLimiter(maxOverride) {
  return rateLimit({
    windowMs: Number(process.env.RATE_LIMIT_INVITE_WINDOW_MS) || 15 * 60 * 1000,
    max:
      maxOverride ??
      (Number(process.env.RATE_LIMIT_INVITE_MAX) ||
        (process.env.NODE_ENV === 'test' ? 1000 : 10)),
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many invitation requests, please try again later',
        },
      });
    },
  });
}

const invitationLimiter = createInvitationLimiter();
router.use(invitationLimiter);

// Public routes
router.get('/preview', previewInvitation);
router.post('/accept', acceptInvitation);
router.get('/inspect/:token', inspectInvitation);
router.get('/:token', inspectInvitation);

// Admin-only routes
router.post('/', requireAuth, requireRole('ADMIN'), createInvitation);
router.get('/', requireAuth, requireRole('ADMIN'), getInvitations);

module.exports = router;
module.exports.createInvitationLimiter = createInvitationLimiter;
