require('dotenv').config();
const { Client, GatewayIntentBits, Partials, Collection } = require('discord.js');
const connectDB = require('./lib/db');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember, Partials.User]
});

// Komut koleksiyonu
client.commands = new Collection();
client.commands.set('ticket', require('./commands/ticket'));

// Eventler
require('./events/ready')(client);
require('./events/interactionCreate')(client);
require('./events/messageCreate')(client);

// Web panel
if (process.env.WEB_ENABLE !== 'false') {
  try {
    const attachWeb = require('./web/server');
    attachWeb(client);
  } catch (e) {
    console.error('[WEB] Yüklenemedi:', e);
  }
}

// Başlat
(async () => {
  try {
    await connectDB();
    await client.login(process.env.TOKEN);
  } catch (e) {
    console.error('[BOOT] Başlatma hatası:', e);
    process.exit(1);
  }
})();

process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED_REJECTION]', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT_EXCEPTION]', err);
});