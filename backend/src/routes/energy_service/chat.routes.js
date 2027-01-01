const { Router } = require('express');
const { requireAuth } = require('../../middleware/energy_service/auth.middleware');
const controller = require('../../controllers/energy_service/chat.controller');
const router = Router();

router.use(requireAuth);
router.get('/', controller.threads);
router.post('/support/open', controller.openSupport);
router.post('/job/:jobId/open', controller.openJob);
router.get('/:type/:chatId', controller.list);
router.post('/:type/:chatId/messages', controller.send);
router.post('/:type/:chatId/read', controller.read);

module.exports = router;
