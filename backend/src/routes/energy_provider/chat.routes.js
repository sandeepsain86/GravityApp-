const { Router } = require('express');
const auth = require('../../middleware/energy_provider/auth');
const controller = require('../../controllers/energy_provider/chatController');
const router = Router();

router.use(auth.authenticate);
router.get('/', controller.threads);
router.post('/support/open', controller.openSupport);
router.post('/job/:jobId/open', controller.openJob);
router.get('/:type/:chatId', controller.list);
router.post('/:type/:chatId/messages', controller.send);
router.post('/:type/:chatId/read', controller.read);

module.exports = router;
