require('dotenv').config();
const { REST, Routes } = require('discord.js');
const ticket = require('./commands/ticket');

const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);

(async () => {
  try {
    const commands = [ticket.data.toJSON()];
    if (process.env.GUILD_ID) {
      await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), { body: commands });
      console.log('Guild komutları yüklendi.');
    } else {
      await rest.put(Routes.applicationCommands(process.env.CLIENT_ID), { body: commands });
      console.log('Global komutlar yüklendi (yayılması zaman alabilir).');
    }
  } catch (e) {
    console.error('[DEPLOY]', e);
  }
})();