const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, PermissionFlagsBits } = require('discord.js');
const Department = require('../models/Department');
const { createTicket, closeTicket, lockTicket, unlockTicket, reopenTicket, getTicketByChannel } = require('../lib/tickets');

module.exports = (client) => {
  client.on('interactionCreate', async (interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        const cmd = client.commands.get(interaction.commandName);
        if (cmd) await cmd.execute(interaction, client);
        return;
      }

      // Departman seçim menüsü -> modal aç
      if (interaction.isStringSelectMenu() && interaction.customId === 'ticket:deptselect') {
        const key = interaction.values[0];
        const dep = await Department.findOne({ guildId: interaction.guild.id, key });
        if (!dep) return interaction.reply({ content: 'Departman bulunamadı.', ephemeral: true });

        const modal = new ModalBuilder().setCustomId(`ticket:openmodal:${key}`).setTitle(`${dep.emoji || '📝'} ${dep.name} • Ticket Aç`);

        const rows = [];
        // 1) Reason
        const reason = new TextInputBuilder()
          .setCustomId('reason')
          .setLabel('Kısaca sebebinizi yazın')
          .setRequired(true)
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(400);
        rows.push(new ActionRowBuilder().addComponents(reason));

        // 2) Custom fields (maks 4)
        const fields = (dep.customFields || []).slice(0, 4);
        for (const f of fields) {
          const input = new TextInputBuilder()
            .setCustomId(`cf_${f.key}`)
            .setLabel(f.label?.slice(0, 45) || f.key)
            .setRequired(!!f.required)
            .setStyle(f.style === 'paragraph' ? TextInputStyle.Paragraph : TextInputStyle.Short)
            .setMaxLength(Math.min(Math.max(f.maxLength || 100, 10), 400));
          rows.push(new ActionRowBuilder().addComponents(input));
        }

        // Discord modal max 5 input izin veriyor
        await interaction.showModal(modal.addComponents(...rows.slice(0, 5)));
        return;
      }

      // Modal submit -> ticket oluştur
      if (interaction.isModalSubmit() && interaction.customId.startsWith('ticket:openmodal:')) {
        const depKey = interaction.customId.split(':').pop();
        const reason = interaction.fields.getTextInputValue('reason');
        const dep = await Department.findOne({ guildId: interaction.guild.id, key: depKey });

        const extraData = {};
        if (dep?.customFields?.length) {
          for (const f of dep.customFields.slice(0, 4)) {
            const val = interaction.fields.getTextInputValue(`cf_${f.key}`);
            if (val) extraData[f.key] = val;
          }
        }

        await interaction.reply({ content: 'Ticket oluşturuluyor...', ephemeral: true });
        try {
          const { channel } = await createTicket({
            client,
            guild: interaction.guild,
            user: interaction.user,
            departmentKey: depKey,
            reason,
            actor: interaction.user,
            extraData
          });
          await interaction.editReply({ content: `Ticket oluşturuldu: <#${channel.id}>` });
        } catch (e) {
          await interaction.editReply({ content: `Hata: ${e.message}` });
        }
        return;
      }

      // Butonlar
      if (interaction.isButton()) {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket) return interaction.reply({ content: 'Bu kanal bir ticket değil.', ephemeral: true });

        const id = interaction.customId;
        if (id === 'ticket:close') {
          if (ticket.ownerId !== interaction.user.id && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Kapatma yetkiniz yok.', ephemeral: true });
          }
          await interaction.reply({ content: 'Ticket kapatılıyor...', ephemeral: true });
          await closeTicket({ client, ticket, closedBy: interaction.user.id, reason: 'Buton ile kapatma', deleteChannel: null });
        } else if (id === 'ticket:lock') {
          if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Lock yetkiniz yok.', ephemeral: true });
          }
          await interaction.deferReply({ ephemeral: true });
          await lockTicket({ client, ticket, lockerId: interaction.user.id });
          await interaction.editReply({ content: 'Ticket kilitlendi.' });
        } else if (id === 'ticket:unlock') {
          if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Unlock yetkiniz yok.', ephemeral: true });
          }
          await interaction.deferReply({ ephemeral: true });
          await unlockTicket({ client, ticket, unlockerId: interaction.user.id });
          await interaction.editReply({ content: 'Ticket kilidi kaldırıldı.' });
        } else if (id === 'ticket:transcript') {
          await interaction.reply({ content: 'Transcript kapatırken log kanalına yüklenecektir. İsterseniz /ticket close ile hemen kapatabilirsiniz.', ephemeral: true });
        } else if (id === 'ticket:quickhelp') {
          await interaction.reply({
            ephemeral: true,
            content:
              [
                'Kullanılabilir komutlar:',
                '- /ticket close | /ticket reopen',
                '- /ticket lock | /ticket unlock',
                '- /ticket add @kullanıcı | /ticket remove @kullanıcı',
                '- /ticket rename yeni-ad',
                '- /ticket priority <low|normal|high|urgent>',
                '- /ticket tag add/remove/list/clear',
                '- /ticket reply <key>'
              ].join('\n')
          });
        } else if (id === 'ticket:reopen') {
          if (ticket.ownerId !== interaction.user.id && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Reopen yetkiniz yok.', ephemeral: true });
          }
          if (ticket.status !== 'closed') {
            return interaction.reply({ content: 'Ticket kapalı değil.', ephemeral: true });
          }
          await interaction.deferReply({ ephemeral: true });
          await reopenTicket({ client, ticket, reopenedBy: interaction.user.id });
          await interaction.editReply({ content: 'Ticket yeniden açıldı.' });
        }
      }
    } catch (e) {
      console.error(e);
      if (!interaction.replied) {
        interaction.reply({ content: 'Bir hata oluştu.', ephemeral: true }).catch(() => {});
      }
    }
  });
};