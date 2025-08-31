const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const ms = require('ms');
const Department = require('../models/Department');
const GuildConfig = require('../models/GuildConfig');
const Ticket = require('../models/Ticket');
const {
  createTicket, closeTicket, reopenTicket,
  lockTicket, unlockTicket, setPriority, renameTicket,
  addUser, removeUser, getTicketByChannel, getGuildConfig,
  addTag, removeTag, clearTags
} = require('../lib/tickets');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Gelişmiş ticket komutları (reopen, tags, custom fields, quick replies)')
    // Aç
    .addSubcommand(sc => sc
      .setName('open')
      .setDescription('Ticket aç')
      .addStringOption(o => o.setName('department').setDescription('Departman anahtarı veya adı').setRequired(true))
      .addStringOption(o => o.setName('reason').setDescription('Sebep').setMaxLength(256)))
    // Kapat
    .addSubcommand(sc => sc
      .setName('close')
      .setDescription('Ticket kapat')
      .addBooleanOption(o => o.setName('delete').setDescription('Kanal silinsin mi? (ayarları override eder)')))
    // Reopen
    .addSubcommand(sc => sc.setName('reopen').setDescription('Kapalı ticketı yeniden aç'))
    // Lock/Unlock
    .addSubcommand(sc => sc.setName('lock').setDescription('Ticket kilitle'))
    .addSubcommand(sc => sc.setName('unlock').setDescription('Ticket kilidini kaldır'))
    // Add/Remove
    .addSubcommand(sc => sc
      .setName('add')
      .setDescription('Bir kullanıcı ekle')
      .addUserOption(o => o.setName('user').setDescription('Kullanıcı').setRequired(true)))
    .addSubcommand(sc => sc
      .setName('remove')
      .setDescription('Bir kullanıcı çıkar')
      .addUserOption(o => o.setName('user').setDescription('Kullanıcı').setRequired(true)))
    // Rename
    .addSubcommand(sc => sc
      .setName('rename')
      .setDescription('Ticket adını değiştir')
      .addStringOption(o => o.setName('name').setDescription('Yeni ad').setRequired(true).setMaxLength(50)))
    // Priority
    .addSubcommand(sc => sc
      .setName('priority')
      .setDescription('Ticket önceliği')
      .addStringOption(o => o
        .setName('level').setDescription('Öncelik')
        .addChoices(
          { name: 'low', value: 'low' },
          { name: 'normal', value: 'normal' },
          { name: 'high', value: 'high' },
          { name: 'urgent', value: 'urgent' }
        ).setRequired(true)))
    // Tags
    .addSubcommandGroup(g => g
      .setName('tag')
      .setDescription('Ticket etiketleri')
      .addSubcommand(sc => sc
        .setName('add')
        .setDescription('Tag ekle')
        .addStringOption(o => o.setName('name').setDescription('tag').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('remove')
        .setDescription('Tag sil')
        .addStringOption(o => o.setName('name').setDescription('tag').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('clear')
        .setDescription('Tüm tagları temizle'))
      .addSubcommand(sc => sc
        .setName('list')
        .setDescription('Tagları listele')))
    // Quick reply
    .addSubcommand(sc => sc
      .setName('reply')
      .setDescription('Hızlı yanıt gönder')
      .addStringOption(o => o.setName('key').setDescription('quick reply key').setRequired(true)))
    // Panel
    .addSubcommand(sc => sc
      .setName('panel')
      .setDescription('Ticket paneli oluştur')
      .addChannelOption(o => o.setName('channel').setDescription('Panelin gideceği kanal').setRequired(true)))
    // Departman yönetimi
    .addSubcommandGroup(g => g
      .setName('department')
      .setDescription('Departman ayarları')
      .addSubcommand(sc => sc
        .setName('add')
        .setDescription('Departman ekle')
        .addStringOption(o => o.setName('key').setDescription('Kısa anahtar (or: destek)').setRequired(true))
        .addStringOption(o => o.setName('name').setDescription('Ad').setRequired(true))
        .addRoleOption(o => o.setName('support_role').setDescription('Destek rolü').setRequired(true))
        .addChannelOption(o => o.setName('category').setDescription('Kategori').setRequired(true))
        .addStringOption(o => o.setName('emoji').setDescription('Emoji (örn: 🔧)').setRequired(false))
        .addStringOption(o => o.setName('description').setDescription('Açıklama').setRequired(false)))
      .addSubcommand(sc => sc
        .setName('remove')
        .setDescription('Departman sil')
        .addStringOption(o => o.setName('key').setDescription('Anahtar').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('list')
        .setDescription('Departmanları listele')))
    // Sunucu ayarları
    .addSubcommandGroup(g => g
      .setName('settings')
      .setDescription('Sunucu ayarları')
      .addSubcommand(sc => sc
        .setName('set-log')
        .setDescription('Log kanalı ata')
        .addChannelOption(o => o.setName('channel').setDescription('Log kanalı').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('set-closed-category')
        .setDescription('Kapalı ticket kategorisi')
        .addChannelOption(o => o.setName('category').setDescription('Kategori').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('set-cooldown')
        .setDescription('Ticket açma cooldown')
        .addStringOption(o => o.setName('duration').setDescription('ör: 5m, 1h, 0').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('set-auto-close')
        .setDescription('Otomatik kapanış süresi')
        .addStringOption(o => o.setName('duration').setDescription('ör: 48h, 0=kapalı').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('allow-multiple')
        .setDescription('Birden fazla açık ticket?')
        .addBooleanOption(o => o.setName('value').setDescription('true/false').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('dm-transcripts')
        .setDescription('Kullanıcıya transcript DM?')
        .addBooleanOption(o => o.setName('value').setDescription('true/false').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('archive')
        .setDescription('Kapatırken silme yerine arşivle?')
        .addBooleanOption(o => o.setName('value').setDescription('true/false').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('quickreply-add')
        .setDescription('Hızlı yanıt ekle')
        .addStringOption(o => o.setName('key').setDescription('anahtar').setRequired(true))
        .addStringOption(o => o.setName('title').setDescription('başlık').setRequired(true))
        .addStringOption(o => o.setName('content').setDescription('içerik').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('quickreply-remove')
        .setDescription('Hızlı yanıt sil')
        .addStringOption(o => o.setName('key').setDescription('anahtar').setRequired(true)))
      .addSubcommand(sc => sc
        .setName('quickreply-list')
        .setDescription('Hızlı yanıtları listele')))
  ,
  async execute(interaction, client) {
    const sub = interaction.options.getSubcommand();
    const group = interaction.options.getSubcommandGroup(false);

    const guild = interaction.guild;
    if (!guild) return interaction.reply({ content: 'Bu komut sadece sunucuda kullanılabilir.', ephemeral: true });

    async function requireTicketChannel() {
      const ticket = await getTicketByChannel(interaction.channelId);
      if (!ticket) {
        await interaction.reply({ content: 'Bu kanal bir ticket kanalı değil.', ephemeral: true });
        return null;
      }
      return ticket;
    }

    function mustBeStaff() {
      if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
        throw new Error('Bu komut için ManageChannels yetkisi gerekir.');
      }
    }

    try {
      if (!group) {
        if (sub === 'open') {
          const depKey = interaction.options.getString('department', true);
          const reason = interaction.options.getString('reason', false) || '';
          await interaction.deferReply({ ephemeral: true });
          try {
            const { channel } = await createTicket({
              client, guild, user: interaction.user, departmentKey: depKey, reason, actor: interaction.user
            });
            await interaction.editReply({ content: `Ticket oluşturuldu: <#${channel.id}>` });
          } catch (e) {
            await interaction.editReply({ content: `Hata: ${e.message}` });
          }
        }
        else if (sub === 'close') {
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          if (ticket.ownerId !== interaction.user.id && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Bu ticketı kapatma yetkiniz yok.', ephemeral: true });
          }
          const del = interaction.options.getBoolean('delete');
          await interaction.reply({ content: 'Ticket kapatılıyor...', ephemeral: true });
          await closeTicket({ client, ticket, closedBy: interaction.user.id, reason: 'Komut ile kapatma', deleteChannel: del === null ? null : !!del });
        }
        else if (sub === 'reopen') {
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          // Sahip veya yetkili açabilir
          if (ticket.ownerId !== interaction.user.id && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Bu ticketı yeniden açma yetkiniz yok.', ephemeral: true });
          }
          if (ticket.status !== 'closed') {
            return interaction.reply({ content: 'Ticket kapalı değil.', ephemeral: true });
          }
          await interaction.deferReply({ ephemeral: true });
          await reopenTicket({ client, ticket, reopenedBy: interaction.user.id });
          await interaction.editReply({ content: 'Ticket yeniden açıldı.' });
        }
        else if (sub === 'lock' || sub === 'unlock') {
          mustBeStaff();
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          await interaction.deferReply({ ephemeral: true });
          if (sub === 'lock') {
            await lockTicket({ client, ticket, lockerId: interaction.user.id });
            await interaction.editReply({ content: 'Ticket kilitlendi.' });
          } else {
            await unlockTicket({ client, ticket, unlockerId: interaction.user.id });
            await interaction.editReply({ content: 'Ticket kilidi kaldırıldı.' });
          }
        }
        else if (sub === 'add' || sub === 'remove') {
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          if (ticket.ownerId !== interaction.user.id && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Bu ticket üzerinde kişi ekleme/çıkarma yetkiniz yok.', ephemeral: true });
          }
          const user = interaction.options.getUser('user', true);
          await interaction.deferReply({ ephemeral: true });
          if (sub === 'add') {
            await addUser({ client, ticket, userId: user.id });
            await interaction.editReply({ content: `${user.tag} eklendi.` });
          } else {
            await removeUser({ client, ticket, userId: user.id });
            await interaction.editReply({ content: `${user.tag} çıkarıldı.` });
          }
        }
        else if (sub === 'rename') {
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          if (ticket.ownerId !== interaction.user.id && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: 'Bu ticket adını değiştirme yetkiniz yok.', ephemeral: true });
          }
          const name = interaction.options.getString('name', true);
          await interaction.deferReply({ ephemeral: true });
          await renameTicket({ client, ticket, newName: name });
          await interaction.editReply({ content: `Ticket adı güncellendi: ${name}` });
        }
        else if (sub === 'priority') {
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          mustBeStaff();
          const level = interaction.options.getString('level', true);
          await interaction.deferReply({ ephemeral: true });
          await setPriority({ client, ticket, level });
          await interaction.editReply({ content: `Öncelik ${level.toUpperCase()} olarak ayarlandı.` });
        }
        else if (sub === 'panel') {
          mustBeStaff();
          const channel = interaction.options.getChannel('channel', true);
          const deps = await Department.find({ guildId: guild.id });
          if (!deps.length) return interaction.reply({ content: 'Önce departman ekleyin: /ticket department add', ephemeral: true });

          const { ActionRowBuilder, StringSelectMenuBuilder, EmbedBuilder } = require('discord.js');
          const menu = new StringSelectMenuBuilder()
            .setCustomId('ticket:deptselect')
            .setPlaceholder('Departman seçin')
            .addOptions(
              deps.slice(0, 25).map(d => ({
                label: d.name.slice(0, 50),
                value: d.key,
                description: d.description?.slice(0, 100) || undefined,
                emoji: d.emoji || undefined
              }))
            );

          const embed = new EmbedBuilder()
            .setColor(0x5865F2)
            .setTitle('🎫 Destek Talebi Oluştur')
            .setDescription('Aşağıdan departman seçin ve açılan formu doldurun.')
            .setFooter({ text: guild.name });

          await channel.send({
            embeds: [embed],
            components: [new ActionRowBuilder().addComponents(menu)]
          });
          await interaction.reply({ content: `Panel gönderildi: <#${channel.id}>`, ephemeral: true });
        }
        else if (sub === 'reply') {
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          const key = interaction.options.getString('key', true).toLowerCase();
          const cfg = await getGuildConfig(guild.id);
          const qr = cfg.quickReplies.find(q => q.key === key);
          if (!qr) return interaction.reply({ content: 'Bu anahtar ile kayıtlı hızlı yanıt yok.', ephemeral: true });
          await interaction.deferReply({ ephemeral: true });
          await interaction.channel.send({ content: qr.content }).catch(() => {});
          await interaction.editReply({ content: `Hızlı yanıt gönderildi: ${qr.title}` });
        }
        else if (group === 'tag') {
          const ticket = await requireTicketChannel();
          if (!ticket) return;
          const subTag = sub; // not used
        }
        else {
          return interaction.reply({ content: 'Bilinmeyen komut.', ephemeral: true });
        }
        return;
      }

      // GROUPED
      if (group === 'tag') {
        const ticket = await requireTicketChannel();
        if (!ticket) return;
        if (ticket.ownerId !== interaction.user.id && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
          return interaction.reply({ content: 'Tag yönetme yetkiniz yok.', ephemeral: true });
        }
        if (sub === 'add') {
          const name = interaction.options.getString('name', true);
          await interaction.deferReply({ ephemeral: true });
          await addTag({ client, ticket, tag: name });
          await interaction.editReply({ content: `Tag eklendi: ${name}` });
        } else if (sub === 'remove') {
          const name = interaction.options.getString('name', true);
          await interaction.deferReply({ ephemeral: true });
          await removeTag({ client, ticket, tag: name });
          await interaction.editReply({ content: `Tag kaldırıldı: ${name}` });
        } else if (sub === 'clear') {
          await interaction.deferReply({ ephemeral: true });
          await clearTags({ client, ticket });
          await interaction.editReply({ content: `Tüm taglar temizlendi.` });
        } else if (sub === 'list') {
          await interaction.reply({ content: ticket.tags?.length ? ticket.tags.join(', ') : 'Tag yok.', ephemeral: true });
        }
      }
      else if (group === 'department') {
        if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({ content: 'ManageGuild yetkisi gerekir.', ephemeral: true });
        }
        if (sub === 'add') {
          const key = interaction.options.getString('key', true).toLowerCase().replace(/[^a-z0-9_-]/g, '');
          const name = interaction.options.getString('name', true);
          const supportRole = interaction.options.getRole('support_role', true);
          const category = interaction.options.getChannel('category', true);
          const emoji = interaction.options.getString('emoji') || '📝';
          const description = interaction.options.getString('description') || '';

          if (!category || category.type !== 4) {
            return interaction.reply({ content: 'Kategori doğru bir kategori kanalı olmalı.', ephemeral: true });
          }

          await Department.create({
            guildId: guild.id,
            key, name, supportRoleId: supportRole.id, categoryId: category.id, emoji, description, customFields: []
          });

          await interaction.reply({ content: `Departman eklendi: ${emoji} ${name} (${key})`, ephemeral: true });
        } else if (sub === 'remove') {
          const key = interaction.options.getString('key', true);
          const del = await Department.findOneAndDelete({ guildId: guild.id, key });
          if (!del) return interaction.reply({ content: 'Böyle bir departman yok.', ephemeral: true });
          await interaction.reply({ content: `Departman silindi: ${del.name} (${del.key})`, ephemeral: true });
        } else if (sub === 'list') {
          const deps = await Department.find({ guildId: guild.id });
          if (!deps.length) return interaction.reply({ content: 'Hiç departman yok.', ephemeral: true });
          const text = deps.map(d => `${d.emoji || '📝'} ${d.name} (${d.key}) • <@&${d.supportRoleId}> • <#${d.categoryId}>`).join('\n');
          await interaction.reply({ content: text, ephemeral: true });
        }
      }
      else if (group === 'settings') {
        if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({ content: 'ManageGuild yetkisi gerekir.', ephemeral: true });
        }
        const cfg = await getGuildConfig(guild.id);

        if (sub === 'set-log') {
          const channel = interaction.options.getChannel('channel', true);
          cfg.logChannelId = channel.id;
          await cfg.save();
          await interaction.reply({ content: `Log kanalı ayarlandı: <#${channel.id}>`, ephemeral: true });
        } else if (sub === 'set-closed-category') {
          const cat = interaction.options.getChannel('category', true);
          if (cat.type !== 4) return interaction.reply({ content: 'Bir kategori kanalı seçin.', ephemeral: true });
          cfg.closedCategoryId = cat.id;
          await cfg.save();
          await interaction.reply({ content: `Kapalı ticket kategorisi: <#${cat.id}>`, ephemeral: true });
        } else if (sub === 'set-cooldown') {
          const dur = interaction.options.getString('duration', true);
          const val = dur === '0' ? 0 : ms(dur);
          if (val === undefined) return interaction.reply({ content: 'Geçersiz süre.', ephemeral: true });
          cfg.cooldownMs = val;
          await cfg.save();
          await interaction.reply({ content: `Cooldown: ${val === 0 ? 'Kapalı' : dur}`, ephemeral: true });
        } else if (sub === 'set-auto-close') {
          const dur = interaction.options.getString('duration', true);
          const val = dur === '0' ? 0 : ms(dur);
          if (val === undefined) return interaction.reply({ content: 'Geçersiz süre.', ephemeral: true });
          cfg.autoCloseAfterMs = val;
          await cfg.save();
          await interaction.reply({ content: `Otomatik kapanış: ${val === 0 ? 'Kapalı' : dur}`, ephemeral: true });
        } else if (sub === 'allow-multiple') {
          const value = interaction.options.getBoolean('value', true);
          cfg.allowMultipleOpenTickets = value;
          await cfg.save();
          await interaction.reply({ content: `Birden fazla açık ticket: ${value ? 'Açık' : 'Kapalı'}`, ephemeral: true });
        } else if (sub === 'dm-transcripts') {
          const value = interaction.options.getBoolean('value', true);
          cfg.dmTranscripts = value;
          await cfg.save();
          await interaction.reply({ content: `Transkript DM: ${value ? 'Açık' : 'Kapalı'}`, ephemeral: true });
        } else if (sub === 'archive') {
          const value = interaction.options.getBoolean('value', true);
          cfg.archiveInsteadOfDelete = value;
          await cfg.save();
          await interaction.reply({ content: `Kapatırken arşivle: ${value ? 'Evet' : 'Hayır (sil)'}`, ephemeral: true });
        } else if (sub === 'quickreply-add') {
          const key = interaction.options.getString('key', true).toLowerCase().replace(/[^a-z0-9_-]/g, '');
          const title = interaction.options.getString('title', true);
          const content = interaction.options.getString('content', true);
          if (cfg.quickReplies.some(q => q.key === key)) {
            return interaction.reply({ content: 'Bu anahtar zaten var.', ephemeral: true });
          }
          cfg.quickReplies.push({ key, title, content });
          await cfg.save();
          await interaction.reply({ content: `Hızlı yanıt eklendi: ${title} (${key})`, ephemeral: true });
        } else if (sub === 'quickreply-remove') {
          const key = interaction.options.getString('key', true);
          cfg.quickReplies = cfg.quickReplies.filter(q => q.key !== key);
          await cfg.save();
          await interaction.reply({ content: `Hızlı yanıt silindi: ${key}`, ephemeral: true });
        } else if (sub === 'quickreply-list') {
          const text = cfg.quickReplies.length ? cfg.quickReplies.map(q => `• ${q.title} (${q.key})`).join('\n') : 'Hızlı yanıt yok.';
          await interaction.reply({ content: text, ephemeral: true });
        }
      }
    } catch (e) {
      console.error(e);
      const msg = typeof e?.message === 'string' ? e.message : 'Beklenmedik bir hata oluştu.';
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp({ content: `Hata: ${msg}`, ephemeral: true }).catch(() => {});
      } else {
        await interaction.reply({ content: `Hata: ${msg}`, ephemeral: true }).catch(() => {});
      }
    }
  }
};