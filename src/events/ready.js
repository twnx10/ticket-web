const { ActivityType } = require('discord.js');
const { startAutoCloser } = require('../lib/tickets');

module.exports = (client) => {
  client.once('ready', async () => {
    console.log(`[READY] ${client.user.tag} olarak giriş yapıldı.`);
    client.user.setActivity({ name: '/ticket panel | /ticket open', type: ActivityType.Playing });
    startAutoCloser(client);
  });
};