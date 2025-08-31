const Ticket = require('../models/Ticket');

module.exports = (client) => {
  client.on('messageCreate', async (msg) => {
    if (!msg.guild || msg.author.bot) return;
    const t = await Ticket.findOne({ channelId: msg.channelId, status: { $in: ['open', 'locked'] } });
    if (!t) return;
    t.lastActivityAt = new Date();
    await t.save().catch(() => {});
  });
};